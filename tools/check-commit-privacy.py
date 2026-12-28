"""Check raw metadata of every outgoing commit. Never log names, addresses or bodies."""
import argparse
import os
import re
import subprocess
import sys

OID = re.compile(r"[0-9a-f]{40}")
NOREPLY = re.compile(rb"(?:[0-9]+\+)?[a-z0-9-]+(?:\[bot\])?@users\.noreply\.github\.com|noreply@github\.com", re.I)
ADDRESS = re.compile(rb"[^\s<>@]+@[^\s<>@]+\.[a-z]{2,}", re.I)


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args],
                                   stderr=subprocess.DEVNULL)


def valid_person(value):
    match = re.fullmatch(rb"([^<>]+) <([^<>]+)> \d+ [+-]\d{4}", value)
    return bool(match and b'@' not in match[1] and NOREPLY.fullmatch(match[2]))


def validate(oid):
    raw = git('cat-file', 'commit', oid)
    header, _, body = raw.partition(b'\n\n')
    for key in (b'author ', b'committer '):
        rows = [line[len(key):] for line in header.splitlines() if line.startswith(key)]
        if len(rows) != 1 or not valid_person(rows[0]):
            raise ValueError()
    # Keep trailers, including co-authors, subject to the same restriction.
    if any(not NOREPLY.fullmatch(addr) for addr in ADDRESS.findall(body)):
        raise ValueError()


def check(base, tip):
    if not (OID.fullmatch(base) and OID.fullmatch(tip)):
        raise ValueError()
    git('merge-base', '--is-ancestor', base, tip)
    revs = git('rev-list', base + '..' + tip).splitlines()
    for rev in revs:
        validate(rev.decode('ascii'))
    return len(revs)


def outgoing(remote):
    if remote != 'origin':
        raise ValueError()
    for line in sys.stdin:
        _, tip, target, base = line.split()
        if not target.startswith('refs/heads/') or tip == '0' * 40:
            raise ValueError()
        if base == '0' * 40:
            base = git('rev-parse', '--verify', 'refs/remotes/origin/main').decode().strip()
        yield base, tip


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--push')
    mode.add_argument('--range', nargs=2)
    args = parser.parse_args(['--push', sys.argv[1]] if os.path.basename(__file__) == 'pre-push' else None)
    try:
        if git('rev-parse', '--is-shallow-repository').strip() != b'false':
            raise ValueError()
        ranges = outgoing(args.push) if args.push else [args.range]
        print('Verified commit metadata:', sum(check(*pair) for pair in ranges))
    except (OSError, ValueError, subprocess.CalledProcessError):
        sys.exit('Blocked: check noreply identities, message, branch ancestry and complete local history.')
