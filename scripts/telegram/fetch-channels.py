#!/usr/bin/env python3
"""
Telegram → past-question files.

The two channels are public, but their posts are not served to anonymous web
previews (t.me/s/ returns the join page), so the files can only be reached with
a real Telegram session. This script logs in once, walks each channel's history,
and saves every document (PDF / Word / zip) with the caption beside it, which is
what the importer needs to file a paper under its course.

Credentials live in quizai/.env.local (never committed):

    TELEGRAM_API_ID=123456
    TELEGRAM_API_HASH=0123456789abcdef0123456789abcdef
    TELEGRAM_SESSION=1BVtsOK...        # a Telethon StringSession
    # or, to log in interactively once:
    TELEGRAM_PHONE=+233XXXXXXXXX

Usage:
    python scripts/telegram/fetch-channels.py --list      # titles only, no download
    python scripts/telegram/fetch-channels.py             # download everything new
    python scripts/telegram/fetch-channels.py --channel Sir_JOHNSON1

Files land in ../telegram-inbox/<channel>/ with a manifest.json that records
each post's id, date, caption, original filename and saved path.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
from pathlib import Path

CHANNELS = ["Sir_JOHNSON1", "ToLORDLISTOWELLsAcademicHelpDesk"]
DOCUMENT_EXTS = {".pdf", ".docx", ".doc", ".zip", ".rar"}
ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT / ".env.local"
OUT_DIR = ROOT.parent / "telegram-inbox"


def load_env() -> dict[str, str]:
    """Read .env.local without a dependency; the shell env wins."""
    values: dict[str, str] = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, raw = line.partition("=")
            values[key.strip()] = raw.strip().strip('"').strip("'")
    for key in list(values):
        if os.environ.get(key):
            values[key] = os.environ[key]
    return values


def safe_name(name: str) -> str:
    name = re.sub(r"[\\/:*?\"<>|\r\n\t]+", " ", name or "")
    name = re.sub(r"\s+", " ", name).strip()
    return name[:120] or "file"


def read_manifest(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {"posts": []}


def write_manifest(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def wanted_document(message) -> bool:
    document = getattr(message, "document", None)
    if not document:
        return False
    attributes = getattr(document, "attributes", []) or []
    for attribute in attributes:
        filename = getattr(attribute, "file_name", None)
        if filename:
            return Path(filename).suffix.lower() in DOCUMENT_EXTS
    # A document without a name is still worth trying: PDFs and zips are the
    # only things these channels post.
    mime = getattr(document, "mime_type", "") or ""
    return any(token in mime for token in ("pdf", "word", "zip", "rar"))


def document_name(message) -> str:
    document = getattr(message, "document", None)
    for attribute in getattr(document, "attributes", []) or []:
        filename = getattr(attribute, "file_name", None)
        if filename:
            return filename
    return f"{message.id}.pdf"


async def run() -> int:
    try:
        from telethon import TelegramClient
        from telethon.sessions import StringSession
    except ImportError:
        print("telethon is not installed:  pip install telethon", file=sys.stderr)
        return 2

    env = load_env()
    api_id = env.get("TELEGRAM_API_ID")
    api_hash = env.get("TELEGRAM_API_HASH")
    session = env.get("TELEGRAM_SESSION")
    phone = env.get("TELEGRAM_PHONE")

    if not api_id or not api_hash:
        print(
            "Missing TELEGRAM_API_ID / TELEGRAM_API_HASH.\n"
            "Create an app at https://my.telegram.org → API development tools,\n"
            "then add both to quizai/.env.local.",
            file=sys.stderr,
        )
        return 2

    only = None
    if "--channel" in sys.argv:
        only = sys.argv[sys.argv.index("--channel") + 1]
    listing = "--list" in sys.argv

    client = TelegramClient(StringSession(session or ""), int(api_id), api_hash)
    await client.connect()
    if not await client.is_user_authorized():
        if not phone:
            print(
                "This device has no Telegram session yet. Add TELEGRAM_SESSION\n"
                "(a Telethon StringSession) to quizai/.env.local, or set\n"
                "TELEGRAM_PHONE and run this with a terminal so the login code\n"
                "can be typed in once.",
                file=sys.stderr,
            )
            return 2
        await client.start(phone=phone)
        print("Session created. Save this into TELEGRAM_SESSION:\n")
        print(client.session.save())
        return 0

    total = 0
    for username in CHANNELS:
        if only and only.lower() != username.lower():
            continue
        try:
            entity = await client.get_entity(username)
        except Exception as error:
            print(f"@{username}: cannot open ({error})", file=sys.stderr)
            continue

        folder = OUT_DIR / username
        manifest_path = folder / "manifest.json"
        manifest = read_manifest(manifest_path)
        seen = {post.get("id") for post in manifest["posts"]}

        print(f"@{username}: {getattr(entity, 'title', username)}")
        async for message in client.iter_messages(entity):
            if not wanted_document(message):
                continue
            name = document_name(message)
            caption = (message.message or "").strip()
            post_id = f"{message.id}"
            if listing:
                print(f"  {message.date:%Y-%m-%d}  {name}  | {caption[:80]}")
                continue
            if post_id in seen and any(
                post.get("id") == post_id and (folder / post.get("file", "")).exists()
                for post in manifest["posts"]
            ):
                continue

            target = folder / f"{message.date:%Y-%m-%d}_{safe_name(name)}"
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                try:
                    await client.download_media(message, file=str(target))
                except Exception as error:
                    print(f"  ! {name}: {error}", file=sys.stderr)
                    continue
            manifest["posts"].append(
                {
                    "id": post_id,
                    "channel": username,
                    "date": message.date.isoformat(),
                    "caption": caption,
                    "name": name,
                    "file": target.name,
                    "bytes": target.stat().st_size if target.exists() else 0,
                }
            )
            write_manifest(manifest_path, manifest)
            total += 1
            print(f"  + {target.name}  ({target.stat().st_size} bytes)")

        write_manifest(manifest_path, manifest)
        print(f"  {len(manifest['posts'])} file(s) in {folder}")

    await client.disconnect()
    if not listing:
        print(f"Downloaded {total} new file(s) into {OUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run()))
