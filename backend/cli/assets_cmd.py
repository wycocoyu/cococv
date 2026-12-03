"""CLI `assets` command group: discover built-in logos & optimize local user images."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Literal, cast

import typer

from backend.asset_pack import search_assets
from backend.cli.errors import CLIError, emit_json
from backend.image_optimizer import optimize_local_image


def register_assets_commands(app: typer.Typer, get_output_context: Any) -> None:
    assets_app = typer.Typer(
        name="assets",
        help="Discover built-in company/school logos and optimize local images for resumes.",
        add_completion=False,
        no_args_is_help=True,
    )

    @assets_app.command("list")
    def list_cmd(
        ctx: typer.Context,
        kind: str = typer.Option(
            "all",
            "--kind",
            help="Filter asset kind ('all', 'company', or 'school').",
        ),
        query: str = typer.Option(
            "",
            "--query",
            "-q",
            help="Case-insensitive keyword filter across key, name, group, and aliases.",
        ),
        json_output: bool = typer.Option(
            False,
            "--json",
            help="Emit a single machine-readable JSON object on stdout.",
        ),
    ) -> None:
        """List repo-tracked company logos and university badges."""
        json_mode, stdout_stream = get_output_context(ctx, json_output)
        norm_kind = kind.strip().lower()
        if norm_kind not in {"all", "company", "school"}:
            raise CLIError(
                f"Invalid kind '{kind}': expected 'all', 'company', or 'school'.",
                code="invalid_argument",
                extra={"command": "assets list"},
            )

        data = search_assets(
            kind=cast(Literal["all", "company", "school"], norm_kind),
            query=query,
        )
        payload = {"ok": True, "command": "assets list", **data}
        if json_mode:
            emit_json(payload, stream=stdout_stream)
            return

        stdout_stream.write(
            f"Companies ({data['counts']['companies']}), Schools ({data['counts']['schools']})\n"
        )
        for item in data["companies"]:
            stdout_stream.write(f"  [company] {item['key']}  {item['name']}  ({item['path']})\n")
        for item in data["schools"]:
            stdout_stream.write(
                f"  [school:{item['group']}] {item['name']}  ({item['path']})\n"
            )
        stdout_stream.flush()

    @assets_app.command("optimize")
    def optimize_cmd(
        ctx: typer.Context,
        file: Path = typer.Argument(..., help="Path to local input image (PNG/JPEG/WebP/BMP/GIF)."),
        output: Path | None = typer.Option(
            None,
            "-o",
            "--output",
            help="Output path for the optimized image file.",
        ),
        kind: str = typer.Option(
            "photo",
            "--kind",
            help="Optimization profile ('photo' or 'logo').",
        ),
        aspect: str = typer.Option(
            "keep",
            "--aspect",
            help="Center crop ratio ('keep', '1:1', '3:4', '4:3').",
        ),
        max_dim: int | None = typer.Option(
            None,
            "--max-dim",
            min=32,
            max=4096,
            help="Maximum width/height in pixels (default: 720 for photo, 256 for logo).",
        ),
        output_format: str = typer.Option(
            "auto",
            "--format",
            help="Output format ('auto', 'png', or 'jpeg').",
        ),
        quality: int = typer.Option(
            88,
            "--quality",
            min=40,
            max=95,
            help="JPEG quality when writing JPEG output.",
        ),
        trim_alpha: bool = typer.Option(
            True,
            "--trim-alpha/--no-trim-alpha",
            help="Trim transparent padding around logos.",
        ),
        data_uri: bool = typer.Option(
            False,
            "--data-uri",
            help="Include base64 data URI in JSON output.",
        ),
        force: bool = typer.Option(
            False,
            "--force",
            help="Overwrite output file if it already exists.",
        ),
        json_output: bool = typer.Option(
            False,
            "--json",
            help="Emit a single machine-readable JSON object on stdout.",
        ),
    ) -> None:
        """Crop, resize, and transcode a local photo or custom logo for XeLaTeX/HTML."""
        json_mode, stdout_stream = get_output_context(ctx, json_output)
        if output is None and not data_uri:
            raise CLIError(
                "Specify -o/--output or --data-uri.",
                code="invalid_argument",
                extra={"command": "assets optimize", "source": str(file)},
            )
        try:
            res = optimize_local_image(
                file,
                output,
                kind=cast(Literal["photo", "logo"], kind.strip().lower()),
                aspect=cast(Literal["keep", "1:1", "3:4", "4:3"], aspect.strip()),
                max_dim=max_dim,
                output_format=cast(Literal["auto", "png", "jpeg"], output_format.strip().lower()),
                quality=quality,
                trim_alpha=trim_alpha,
                emit_data_uri=data_uri,
                force=force,
            )
        except FileNotFoundError as exc:
            raise CLIError(str(exc), code="file_not_found", extra={"command": "assets optimize"}) from exc
        except FileExistsError as exc:
            raise CLIError(str(exc), code="file_exists", extra={"command": "assets optimize"}) from exc
        except ValueError as exc:
            raise CLIError(str(exc), code="invalid_argument", extra={"command": "assets optimize"}) from exc
        except Exception as exc:
            raise CLIError(f"Failed to optimize image: {exc}", code="optimize_failed", extra={"command": "assets optimize"}) from exc

        payload = {"command": "assets optimize", **res}
        if json_mode:
            emit_json(payload, stream=stdout_stream)
            return

        stdout_stream.write(
            f"Optimized {file} -> {res['output'] or '[data_uri]'} ({res['format']} {res['width']}x{res['height']}, {res['bytes']} bytes)\n"
        )
        stdout_stream.flush()

    app.add_typer(assets_app, name="assets")
