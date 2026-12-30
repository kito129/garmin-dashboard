"""Commands the owner runs inside the api container: python -m app.identity.cli create-user."""

import argparse
import getpass
import sys
import warnings
from collections.abc import Sequence
from typing import NoReturn

from sqlalchemy.orm import Session

from app.db import DatabaseNotConfigured, get_engine
from app.identity.passwords import PasswordLength
from app.identity.users import UserRefused, create_user, existing_conflict


class _QuietParser(argparse.ArgumentParser):
    """argparse quotes the arguments it refuses, and one of them can be a password."""

    def error(self, message: str) -> NoReturn:
        self.print_usage(sys.stderr)
        self.exit(2, "Invalid arguments. A password is never passed as an argument.\n")


def _parser() -> argparse.ArgumentParser:
    # No abbreviations: --password would otherwise be read as --password-stdin.
    parser = _QuietParser(prog="python -m app.identity.cli", allow_abbrev=False)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create-user", allow_abbrev=False)
    create.add_argument("--email", required=True)
    create.add_argument("--role", required=True, choices=("owner", "member"))
    create.add_argument("--tester", action="store_true", help="mark a member as the tester")
    create.add_argument("--password-stdin", action="store_true", help="read the password as one line of input")
    create.add_argument("--if-missing", action="store_true", help="do nothing if the user is already there")
    return parser


def _read_password(from_stdin: bool) -> str | None:
    if from_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    with warnings.catch_warnings():
        # Without a terminal getpass would warn and then show what is typed.
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass("Password: ")
        except (getpass.GetPassWarning, EOFError):
            return None


def _fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def _create_user(args: argparse.Namespace) -> int:
    with Session(get_engine()) as db:
        if args.if_missing and existing_conflict(db, args.email, args.role, args.tester) is not None:
            print("Already there, nothing changed.")
            return 0
        password = _read_password(args.password_stdin)
        if password is None:
            return _fail("No terminal to ask for the password. Use --password-stdin.")
        create_user(db, args.email, password, args.role, is_tester=args.tester)
        db.commit()
    print("User created.")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        return _create_user(args)
    except (UserRefused, PasswordLength, DatabaseNotConfigured) as error:
        # These messages are fixed text of this package.
        return _fail(str(error))
    except Exception as error:
        # The class name only: the message can carry SQL or the database URL.
        return _fail(f"create-user failed: {type(error).__name__}")


if __name__ == "__main__":
    sys.exit(main())
