"""Upload an RPM bundle to the Play internal-testing track, or print the next free versionCode.

Needs RPM_PLAY_SERVICE_ACCOUNT (service-account JSON). Run through scripts/play-release.sh.
"""
import json, os, sys
from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

PACKAGE = "rpm.vishwa"
TRACK = "internal"

def service():
    info = json.loads(os.environ["RPM_PLAY_SERVICE_ACCOUNT"])
    creds = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    return build("androidpublisher", "v3", credentials=creds, cache_discovery=False).edits()

def next_version(edits):
    edit = edits.insert(packageName=PACKAGE, body={}).execute()["id"]
    try:
        codes = [int(b["versionCode"]) for b in edits.bundles().list(packageName=PACKAGE, editId=edit).execute().get("bundles", [])]
    finally:
        edits.delete(packageName=PACKAGE, editId=edit).execute()
    return max(codes, default=0) + 1

def upload(edits, aab, notes):
    edit = edits.insert(packageName=PACKAGE, body={}).execute()["id"]
    media = MediaFileUpload(aab, mimetype="application/octet-stream", resumable=True)
    code = edits.bundles().upload(packageName=PACKAGE, editId=edit, media_body=media).execute()["versionCode"]
    release = {"versionCodes": [str(code)], "status": "completed", "releaseNotes": [{"language": "en-US", "text": notes[:500]}]}
    edits.tracks().update(packageName=PACKAGE, editId=edit, track=TRACK, body={"track": TRACK, "releases": [release]}).execute()
    edits.commit(packageName=PACKAGE, editId=edit).execute()
    print(f"uploaded versionCode {code} to {TRACK}")

if __name__ == "__main__":
    edits = service()
    if sys.argv[1] == "--next-version":
        print(next_version(edits))
    else:
        upload(edits, sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "Update")
