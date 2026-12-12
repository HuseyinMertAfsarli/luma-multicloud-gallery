"""Opt-in AWS composition using an explicitly supplied rotating federation token."""

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.credentials import AssumeRoleWithWebIdentityProvider, CredentialResolver
from botocore.session import Session

from .dynamo import DynamoRepository
from .service import Gallery
from .storage import S3Storage

REGION = "eu-north-1"
ROLE = re.compile(r"arn:aws:iam::[0-9]{12}:role/[A-Za-z0-9+=,.@_/-]{1,512}")


@dataclass(frozen=True, slots=True)
class AwsSettings:
    table: str
    bucket: str
    role: str
    token_file: str
    cursor_key: bytes


def aws_settings(env: Mapping[str, str]) -> AwsSettings:
    table = env.get("LUMA_DYNAMO_TABLE", "")
    bucket = env.get("LUMA_PHOTO_BUCKET", "")
    role = env.get("LUMA_AWS_ROLE_ARN", "")
    token_file = Path(env.get("LUMA_AWS_TOKEN_FILE", ""))
    cursor_key = env.get("LUMA_CURSOR_SECRET", "").encode()
    if (
        env.get("LUMA_PERSISTENCE") != "aws"
        or env.get("LUMA_AWS_REGION") != REGION
        or not re.fullmatch(r"[A-Za-z0-9_.-]{3,255}", table)
        or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket)
        or not ROLE.fullmatch(role)
        or not token_file.is_absolute()
        or not token_file.is_file()
        or len(cursor_key) < 32
    ):
        raise ValueError("Missing or invalid durable adapter configuration.")
    return AwsSettings(table, bucket, role, str(token_file), cursor_key)


def build_aws_gallery(settings: AwsSettings) -> Gallery:
    session = Session()
    session.set_config_variable("config_file", os.devnull)
    session.set_config_variable("credentials_file", os.devnull)
    session.set_config_variable("region", REGION)
    session.get_component("config_store").set_config_variable("profile", None)
    session.set_config_variable("ignore_configured_endpoint_urls", True)
    federation = AssumeRoleWithWebIdentityProvider(
        load_config=lambda: {
            "profiles": {
                "luma-runtime": {
                    "role_arn": settings.role,
                    "web_identity_token_file": settings.token_file,
                    "role_session_name": "luma-azure-functions",
                }
            }
        },
        client_creator=session.create_client,
        profile_name="luma-runtime",
        disable_env_vars=True,
    )
    session.register_component("credential_provider", CredentialResolver([federation]))
    config = Config(
        connect_timeout=2,
        read_timeout=4,
        retries={"mode": "standard", "total_max_attempts": 2},
        ignore_configured_endpoint_urls=True,
    )
    session.set_default_client_config(config)
    aws = boto3.Session(botocore_session=session, region_name=REGION)
    s3 = aws.client(
        "s3",
        endpoint_url=f"https://s3.{REGION}.amazonaws.com",
        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
    )
    return Gallery(
        DynamoRepository(aws.client("dynamodb"), settings.table),
        S3Storage(s3, settings.bucket),
        settings.cursor_key,
    )
