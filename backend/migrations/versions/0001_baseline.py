"""Empty baseline.

No tables yet: they arrive together with user accounts. This revision only gives
the database a starting point, so later revisions have something to build on.
"""

from collections.abc import Sequence

revision: str = "0001_baseline"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
