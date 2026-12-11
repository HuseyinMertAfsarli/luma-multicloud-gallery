from decimal import Decimal

from boto3.dynamodb.types import TypeDeserializer, TypeSerializer
from botocore.exceptions import ClientError

_SERIAL = TypeSerializer()
_DESERIAL = TypeDeserializer()
RETRYABLE = {
    "ConditionalCheckFailed",
    "TransactionConflict",
    "ProvisionedThroughputExceeded",
    "ThrottlingError",
}


def wire(values):
    return {key: _SERIAL.serialize(value) for key, value in values.items()}


def unpack(values):
    def normalize(value):
        if isinstance(value, Decimal):
            if value != int(value):
                raise ValueError("Unexpected fractional table value.")
            return int(value)
        if isinstance(value, dict):
            return {key: normalize(item) for key, item in value.items()}
        return value

    return {key: normalize(_DESERIAL.deserialize(value)) for key, value in values.items()}


class DynamoStore:
    def __init__(self, client, table):
        self.client = client
        self.table = table

    def get(self, pk, sk):
        result = self.client.get_item(
            TableName=self.table,
            Key=wire({"pk": pk, "sk": sk}),
            ConsistentRead=True,
        )
        return unpack(result["Item"]) if "Item" in result else None

    def query(self, pk, *, prefix=None, through=None, limit=50, start=None, descending=False):
        expression = "pk = :pk"
        values = {":pk": pk}
        if prefix is not None:
            expression += " AND begins_with(sk, :prefix)"
            values[":prefix"] = prefix
        if through is not None:
            expression += " AND sk <= :through"
            values[":through"] = through
        args = {
            "TableName": self.table,
            "KeyConditionExpression": expression,
            "ExpressionAttributeValues": wire(values),
            "ConsistentRead": True,
            "Limit": limit,
            "ScanIndexForward": not descending,
        }
        if start:
            args["ExclusiveStartKey"] = wire({"pk": pk, "sk": start})
        result = self.client.query(**args)
        cursor = (
            unpack(result["LastEvaluatedKey"])["sk"] if result.get("LastEvaluatedKey") else None
        )
        return [unpack(row) for row in result["Items"]], cursor

    def put(self, row, condition=None, values=None):
        args = {"TableName": self.table, "Item": wire(row)}
        if condition:
            args["ConditionExpression"] = condition
        if values:
            args["ExpressionAttributeValues"] = wire(values)
        return {"Put": args}

    def delete(self, pk, sk, condition=None, values=None):
        args = {"TableName": self.table, "Key": wire({"pk": pk, "sk": sk})}
        if condition:
            args["ConditionExpression"] = condition
        if values:
            args["ExpressionAttributeValues"] = wire(values)
        return {"Delete": args}

    def quota(self, owner, increment, limit):
        condition = (
            "attribute_not_exists(used) OR used < :limit" if increment > 0 else "used > :limit"
        )
        return {
            "Update": {
                "TableName": self.table,
                "Key": wire({"pk": f"USER#{owner}", "sk": "QUOTA"}),
                "UpdateExpression": "ADD used :change",
                "ConditionExpression": condition,
                "ExpressionAttributeValues": wire({":change": increment, ":limit": limit}),
            }
        }

    def commit(self, actions):
        try:
            self.client.transact_write_items(TransactItems=actions)
        except ClientError as error:
            code = error.response["Error"]["Code"]
            reasons = {
                reason.get("Code") for reason in error.response.get("CancellationReasons", [])
            }
            reasons -= {None, "None"}
            if (
                code == "TransactionCanceledException" and reasons and reasons <= RETRYABLE
            ) or code in {
                "TransactionConflictException",
                "ProvisionedThroughputExceededException",
                "ThrottlingException",
            }:
                return False
            raise
        return True
