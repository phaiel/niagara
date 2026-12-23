"""The shared contract (config/api-contract.json) and the structured error every API layer raises.

Constants that both engines need live in the JSON file, never in Python or JavaScript.
"""

import json
import pathlib

CONTRACT = json.loads((pathlib.Path(__file__).parent / "config/api-contract.json").read_text())
LIMITS = CONTRACT["limits"]
MODEL = CONTRACT["model"]
AGGREGATES = CONTRACT["aggregates"]
SNAPSHOTS = CONTRACT["snapshots"]


class APIError(Exception):
    def __init__(self, code, message, hint, status=400):
        super().__init__(message)
        self.code = code
        self.hint = hint
        self.status = status


def fail(code, message, hint, status=400):
    raise APIError(code, message, hint, status)
