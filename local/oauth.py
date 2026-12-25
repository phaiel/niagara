"""Read-only Viessmann OAuth 2.0 PKCE helper. Token file is private, not in repo."""

import os, json, secrets, hashlib, base64, urllib.parse, urllib.request, urllib.error, pathlib, getpass, time

IAM = "https://iam.viessmann-climatesolutions.com/idp/v3"
TOKEN_FILE = pathlib.Path(os.getenv("TOKEN_FILE", "/data/viessmann-token.json"))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def save_token(data):
    TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    data = dict(data)
    if "expires_in" in data:
        data["expires_at"] = time.time() + int(data["expires_in"])
    fd = os.open(str(TOKEN_FILE) + ".tmp", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(data, f)
    os.replace(str(TOKEN_FILE) + ".tmp", TOKEN_FILE)
    TOKEN_FILE.chmod(0o600)
    return data


def exchange(params):
    req = urllib.request.Request(
        IAM + "/token",
        data=urllib.parse.urlencode(params).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        method="POST",
    )
    with OPENER.open(req, timeout=20) as response:
        return json.load(response)


def main():
    cid = os.environ.get("VIESSMANN_CLIENT_ID") or input("OAuth client ID: ").strip()
    redirect = os.environ.get("VIESSMANN_REDIRECT_URI", "http://localhost:4200")
    if not cid:
        raise SystemExit("Set VIESSMANN_CLIENT_ID in .env")
    verifier = secrets.token_urlsafe(64)
    state = secrets.token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    url = (
        IAM
        + "/authorize?"
        + urllib.parse.urlencode(
            {
                "client_id": cid,
                "redirect_uri": redirect,
                "response_type": "code",
                "scope": "IoT openid",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "state": state,
            }
        )
    )
    print("Open this official Viessmann sign-in URL in your own browser:\n" + url)
    print("After sign-in, paste the full redirect URL (even if localhost doesn't load).")
    full = getpass.getpass("Redirect URL: ").strip()
    parsed = urllib.parse.urlparse(full)
    expected = urllib.parse.urlparse(redirect)
    if (parsed.scheme, parsed.netloc, parsed.path) != (expected.scheme, expected.netloc, expected.path):
        raise SystemExit("Redirect URI did not match.")
    q = urllib.parse.parse_qs(parsed.query)
    if q.get("state", [""])[0] != state:
        raise SystemExit("OAuth state mismatch, try again.")
    code = q.get("code", [""])[0]
    if not code:
        raise SystemExit("No authorization code returned.")
    data = exchange(
        {
            "grant_type": "authorization_code",
            "client_id": cid,
            "redirect_uri": redirect,
            "code": code,
            "code_verifier": verifier,
        }
    )
    save_token(data)
    print("Authorized. Token stored privately in the credentials volume.")


if __name__ == "__main__":
    main()
