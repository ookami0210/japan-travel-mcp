#!/usr/bin/env python3
"""Remove residue files from the Hugging Face dataset.

Uploads only add or replace files, so anything that reached the dataset by
accident stays there until it is deleted on purpose. Two kinds did, before
upload_dataset.py learned to skip them:

  - "name 2.json" conflict copies written by a desktop sync tool
  - iteration backups ("*.bak", "*.bak_*")

Nothing reads them, but they are public and are downloaded by anyone who
clones the dataset.

A conflict copy is deleted only when the file it is a copy of is still in the
dataset; a copy with no original is reported and left alone.

Usage:
  python3 scrapers/hf/delete_residue.py            # list what would go
  python3 scrapers/hf/delete_residue.py --apply    # delete in one commit

Env: HF_DATASET_REPO (default open-travel/japan-travel-mcp-data),
     HF_TOKEN (needed for --apply).
"""
from __future__ import annotations

import argparse
import os
import re
import sys

DEFAULT_REPO = "open-travel/japan-travel-mcp-data"

# "<stem> 2<.ext…>" at the end of the path: the copy marker sits right before
# the extension, or at the very end when the name has none.
COPY_RE = re.compile(r" 2(?=(\.[^/]*)?$)")
BACKUP_RE = re.compile(r"\.bak(_[^/]*)?$")


def classify(path: str, all_paths: set[str]) -> str | None:
    """Return why `path` is residue, or None to keep it.

    Reasons: "backup", "copy" (original present), "copy_without_original"
    (reported, never deleted).
    """
    name = path.rsplit("/", 1)[-1]
    if BACKUP_RE.search(name):
        return "backup"
    if COPY_RE.search(name):
        original = path[: len(path) - len(name)] + COPY_RE.sub("", name, count=1)
        return "copy" if original in all_paths else "copy_without_original"
    return None


def plan(all_paths: list[str]) -> tuple[list[str], list[str]]:
    """Split the repo listing into (to_delete, orphan_copies)."""
    known = set(all_paths)
    to_delete: list[str] = []
    orphans: list[str] = []
    for p in sorted(all_paths):
        reason = classify(p, known)
        if reason in ("backup", "copy"):
            to_delete.append(p)
        elif reason == "copy_without_original":
            orphans.append(p)
    return to_delete, orphans


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="delete (default: list only)")
    args = ap.parse_args()

    from huggingface_hub import CommitOperationDelete, HfApi

    repo = os.environ.get("HF_DATASET_REPO", DEFAULT_REPO)
    token = os.environ.get("HF_TOKEN") or None
    api = HfApi(token=token)

    all_paths = list(api.list_repo_files(repo_id=repo, repo_type="dataset"))
    to_delete, orphans = plan(all_paths)

    print(f"[residue] {repo}: {len(all_paths)} files, {len(to_delete)} to delete")
    by_dir: dict[str, int] = {}
    for p in to_delete:
        d = p.rsplit("/", 1)[0] if "/" in p else "."
        by_dir[d] = by_dir.get(d, 0) + 1
    for d, n in sorted(by_dir.items()):
        print(f"[residue]   {n:5d}  {d}/")
    for p in orphans:
        print(f"[residue] KEEP (no original in the dataset): {p}")

    if not to_delete:
        print("[residue] nothing to delete")
        return 0
    if not args.apply:
        print("[residue] list only — pass --apply to delete")
        return 0
    if not token:
        print("[residue] HF_TOKEN is required for --apply", file=sys.stderr)
        return 1

    api.create_commit(
        repo_id=repo,
        repo_type="dataset",
        operations=[CommitOperationDelete(path_in_repo=p) for p in to_delete],
        commit_message=f"Remove {len(to_delete)} sync conflict copies and backups",
    )
    remaining, _ = plan(list(api.list_repo_files(repo_id=repo, repo_type="dataset")))
    if remaining:
        print(f"[residue] {len(remaining)} files still present after the commit", file=sys.stderr)
        return 1
    print(f"[residue] deleted {len(to_delete)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
