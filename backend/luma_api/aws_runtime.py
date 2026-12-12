"""Compose durable AWS adapters with an explicit workload credential provider."""

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.credentials import AssumeRoleWithWebIdentityProvider, CredentialResolver
from botocore.session import Session

from .dynamo import DynamoRepository
from .service import Gallery
from .storage import S3Storage
from .workload import REGION, ManagedIdentity, WorkloadCredentials

ROLE = re.compile(r"arn:aws:iam::[0-9]{12}:role/[A-Za-z0-9+=,.@_/-]{1,512}")


@dataclass(frozen=True, slots=True)
class AwsSettings:
    table: str
    bucket: str
    role: str
    token_file: str | None
    cursor_key: bytes = field(repr=False)
    identity: ManagedIdentity | None = field(default=None, repr=False)


def aws_settings(env: Mapping[str, str]) -> AwsSettings:
    table = env.get("LUMA_DYNAMO_TABLE", "")
    bucket = env.get("LUMA_PHOTO_BUCKET", "")
    role = env.get("LUMA_AWS_ROLE_ARN", "")
    source = env.get("LUMA_AWS_CREDENTIAL_SOURCE", "token_file")
    secret = env.get("LUMA_CURSOR_SECRET", "")
    cursor_key = secret.encode()
    if (
        env.get("LUMA_PERSISTENCE") != "aws"
        or env.get("LUMA_AWS_REGION") != REGION
        or not re.fullmatch(r"[A-Za-z0-9_.-]{3,255}", table)
        or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket)
        or not ROLE.fullmatch(role)
        or not 32 <= len(cursor_key) <= 256
        or not secret.strip()
        or secret.lstrip().lower().startswith("@microsoft.keyvault")
    ):
        raise ValueError("Missing or invalid durable adapter configuration.")
    if source == "azure_managed_identity" and not env.get("LUMA_AWS_TOKEN_FILE"):
        return AwsSettings(table, bucket, role, None, cursor_key, ManagedIdentity.from_env(env))
    token_file = Path(env.get("LUMA_AWS_TOKEN_FILE", ""))
    if source == "token_file" and token_file.is_absolute() and token_file.is_file():
        return AwsSettings(table, bucket, role, str(token_file), cursor_key)
    raise ValueError("Missing or invalid explicit credential provider.")


def build_aws_gallery(
    settings: AwsSettings, workload: WorkloadCredentials | None = None
) -> Gallery:
    session = Session()
    session.set_config_variable("config_file", os.devnull)
    session.set_config_variable("credentials_file", os.devnull)
    session.set_config_variable("region", REGION)
    session.get_component("config_store").set_config_variable("profile", None)
    session.set_config_variable("ignore_configured_endpoint_urls", True)
    if settings.identity is not None:
        workload = workload or WorkloadCredentials(settings.identity, settings.role)
        session.register_component("credential_provider", CredentialResolver([workload]))
    elif settings.token_file:
        federation = AssumeRoleWithWebIdentityProvider(
            load_config=lambda: {
                "profiles": {
                    "luma-runtime": {
                        "role_arn": settings.role,
                        "web_identity_token_file": settings.token_file,
                        "role_session_name": "luma-local",
                    }
                }
            },
            client_creator=session.create_client,
            profile_name="luma-runtime",
            disable_env_vars=True,
        )
        session.register_component("credential_provider", CredentialResolver([federation]))
    else:
        raise ValueError("Missing explicit AWS credential provider.")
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
        S3Storage(s3, settings.bucket, workload.check_signature_lifetime if workload else None),
        settings.cursor_key,
    )
