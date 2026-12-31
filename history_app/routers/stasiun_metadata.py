"""Download a station's metadata file: SC3ML as INV_URL sends it, or converted to FDSN StationXML."""
import io
import logging
import re
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

import core.save_to_db as core
from databases.database import db_dependency
from models.models import Stasiun

log = logging.getLogger("station_history")

router = APIRouter()

FILE_SUFFIX = {"sc3ml": "sc3ml.xml", "stationxml": "station.xml"}


@router.get("/stasiun_metadata/{stasiun_code}/{file_format}")
def download_metadata(db: db_dependency, stasiun_code: str, file_format: Literal["sc3ml", "stationxml"]):
    """404 unknown station, 400 no metadata file for it, 502 metadata server failed or sent another format."""
    stasiun: Stasiun | None = db.query(Stasiun).filter(Stasiun.kode_stasiun == stasiun_code).first()
    if not stasiun:
        raise HTTPException(status_code=404, detail="Stasiun not found.")
    code, network = stasiun.kode_stasiun.strip(), (stasiun.net or "IA").strip() or "IA"
    db.rollback()  # end the read before waiting on the metadata server (see updatestationhistory)

    url = core.inventory_url(code, network)
    try:
        content = core.fetch_metadata_file(url)
    except core.MetadataUnavailable as e:
        raise HTTPException(status_code=502, detail=f"metadata service unavailable: {e}")
    if content is None:
        raise HTTPException(status_code=400, detail="stasiun inventory not found.")

    source_format = core.metadata_format(content)
    if source_format is None:
        raise HTTPException(status_code=502, detail=f"{url} did not send a readable metadata file")

    if file_format == "sc3ml":
        if source_format != "sc3ml":
            raise HTTPException(status_code=502, detail="the metadata service does not provide SC3ML")
        body = content
    elif source_format == "stationxml":
        body = content
    else:
        out = io.BytesIO()
        try:
            core.parse_inventory(content, url).write(out, format="STATIONXML", validate=False)
        except core.MetadataUnavailable as e:
            raise HTTPException(status_code=502, detail=str(e))
        except Exception as e:
            log.error("StationXML conversion failed for %s: %s", url, e)
            raise HTTPException(status_code=502, detail="the metadata could not be converted to StationXML")
        body = out.getvalue()

    name = re.sub(r"[^A-Za-z0-9]", "", network) + "." + re.sub(r"[^A-Za-z0-9]", "", code)
    return Response(
        content=body,
        media_type="application/xml",
        headers={"Content-Disposition": f'inline; filename="{name}.{FILE_SUFFIX[file_format]}"'},
    )
