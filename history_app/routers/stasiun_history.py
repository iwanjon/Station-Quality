# # from typing import Annotated
from pydantic import BaseModel, Field
# from sqlalchemy.orm import Session
from fastapi import APIRouter, Depends, HTTPException, Path
from starlette import status
from helpers.helper import clear_static_images_only
from models.models import MetadataXMLPath, StasiunHistory, Stasiun
from databases.database import db_dependency
import core.save_to_db as core
from core.save_to_db import get_station_history
import json
import logging
import math
import os
from sqlalchemy import func, or_
from datetime import datetime, timedelta
from config import settings


log = logging.getLogger("station_history")

router = APIRouter()


# def get_db():
#     db = SessionLocal()
#     try:
#         yield db
#     finally:
#         db.close()


# db_dependency = Annotated[Session, Depends(get_db)]

def to_db_datetime(value):
    """A metadata time as a DATETIME column holds it: naive UTC, rounded to the second.

    Saving and looking up must use this same value. MySQL rounds fractions of a second itself, so a
    lookup with any other rounding misses the saved row and a duplicate is added on every update.
    """
    if value is None:
        return None
    dt = value.datetime if hasattr(value, "datetime") else value
    if dt.microsecond >= 500000:
        dt = dt + timedelta(seconds=1)
    return dt.replace(microsecond=0, tzinfo=None)


def same_value(old, new, rel_tol=1e-9, abs_tol=0.0):
    """True when a stored value equals a new one, as far as the column can hold it.

    MySQL keeps `sampling_rate` as a 32-bit FLOAT and `total_gain` as a whole number, so numbers are
    compared with a tolerance; a plain == would report a change on every update. The default only
    absorbs the rounding of a JSON double (PAZ values).
    """
    if isinstance(old, dict) and isinstance(new, dict):
        return old.keys() == new.keys() and all(same_value(old[k], new[k], rel_tol, abs_tol) for k in old)
    if isinstance(old, (list, tuple)) and isinstance(new, (list, tuple)):
        return len(old) == len(new) and all(same_value(a, b, rel_tol, abs_tol) for a, b in zip(old, new))
    numbers = (int, float)
    if isinstance(old, numbers) and isinstance(new, numbers) and not isinstance(old, bool) and not isinstance(new, bool):
        return math.isclose(old, new, rel_tol=rel_tol, abs_tol=abs_tol)
    return old == new


def history_changed(row, values) -> bool:
    """Whether writing `values` changes a stored history row (the identifying columns already match)."""
    return not (
        same_value(row.total_gain, values["total_gain"], rel_tol=0, abs_tol=0.5)  # stored rounded
        and same_value(row.input_unit, values["input_unit"])
        and same_value(row.end_date, values["end_date"])
        and same_value(row.sampling_rate, values["sampling_rate"], rel_tol=1e-6)  # 32-bit FLOAT
        and same_value(row.paz, values["paz"])
    )



# # Example Usage
# date_str = "2023-08-06T07:45:29.525000Z"
# rounded_dt = round_datetime(date_str)

# print("Original datetime:", date_str)
# print("Rounded datetime:", rounded_dt)


def encode_complex_pairs(obj):
    if isinstance(obj, complex):
        return {"__type__": "complex", "re": float(obj.real), "im": float(obj.imag)}
    raise TypeError(f"Not JSON-serializable: {type(obj).__name__}")

def decode_complex_pairs(d):
    if isinstance(d, dict) and d.get("__type__") == "complex":
        return complex(d["re"], d["im"])
    return d

class TodoRequest(BaseModel):
    title: str = Field(min_length=3)
    description: str = Field(min_length=3, max_length=100)
    priority: int = Field(gt=0, lt=6)
    complete: bool




@router.get("/stasiun_history/{stasiun_code}", status_code=status.HTTP_200_OK)
def getstationhistory(db: db_dependency, stasiun_code:str):

    stasiun:Stasiun|None = db.query(Stasiun).filter(Stasiun.kode_stasiun == stasiun_code).first()

    
    if not stasiun :
        raise HTTPException(status_code=404, detail='Stasiun not found.')
    
    log.info(stasiun.__dict__)
    
    stasiun_hist = db.query(StasiunHistory).filter(StasiunHistory.stasiun_id == stasiun.stasiun_id).all()
    
    if len(stasiun_hist) > 0:
        return stasiun_hist
    raise HTTPException(status_code=404, detail='stasiun history not found.')








@router.put("/stasiun_history/{stasiun_code}", status_code=status.HTTP_204_NO_CONTENT)
def updatestationhistory(db: db_dependency, stasiun_code: str):
    # A plain def runs in a worker thread, so waiting for the metadata service does not stop the app.
    stasiun:Stasiun|None = db.query(Stasiun).filter(Stasiun.kode_stasiun == stasiun_code).first()
    if not stasiun :
        raise HTTPException(status_code=404, detail='Stasiun not found.')
    stasiun_id, network = stasiun.stasiun_id, stasiun.net

    # End the read before the slow call: an open transaction keeps a lock on `stasiun` that blocks
    # schema changes, and every query queued behind them.
    db.rollback()

    xml_url = settings.INV_URL
    xml_path:MetadataXMLPath|None = db.query(MetadataXMLPath).filter(MetadataXMLPath.path == xml_url).first()

    # renew data when xml path is updated in .env
    if not xml_path:
        delete_count = db.query(MetadataXMLPath).delete()
        log.info("========= deleted MetadataXMLPath row {} ========".format(delete_count))
        new_xml_path = MetadataXMLPath()
        new_xml_path.path = xml_url
        new_xml_path.updated_at = datetime.now()
        
        db.add(new_xml_path)
        db.flush()
        db.commit()
        
        delete_count = db.query(StasiunHistory).delete()
        log.info("========= deleted StasiunHistory row {} ========".format(delete_count))
        
        deleted_static_images = clear_static_images_only()
        log.info("========= deleted deleted_static_images {} ========".format(deleted_static_images))
    
    history_data = get_station_history(stasiun_code, True, network)
    if not history_data:
        raise HTTPException(status_code=404, detail='no channels in the station metadata.')
    log.info("history_data: {}".format(history_data))

    # One transaction: the station's rows match the metadata afterwards, or nothing changed.
    kept = set()
    added = changed = 0
    old_images = set()  # images that rows used before this update
    try:
        for i in history_data:
            start_date = to_db_datetime(i[6])
            location_code = i[15]
            # Rows saved before the location_code column existed hold NULL for "no location code".
            same_location = StasiunHistory.location_code == location_code
            if location_code == "":
                same_location = or_(same_location, StasiunHistory.location_code.is_(None))
            row = db.query(StasiunHistory).filter(
                StasiunHistory.stasiun_id == stasiun_id,
                StasiunHistory.channel == i[1],
                same_location,
                StasiunHistory.sensor_name == i[2],
                StasiunHistory.digitizer_name == i[3],
                StasiunHistory.start_date == start_date,
            ).first()
            values = {
                "total_gain": i[4],
                "input_unit": i[5],
                "end_date": to_db_datetime(i[7]),
                "sampling_rate": i[12],
                "paz": json.loads(json.dumps(i[13], default=encode_complex_pairs, ensure_ascii=False)),
            }
            if row is None:
                row = StasiunHistory(stasiun_id=stasiun_id)
                added += 1
            else:
                if history_changed(row, values):
                    changed += 1
                old_images.add(row.response_path)

            row.channel = i[1]
            row.location_code = location_code
            row.sensor_name = i[2]
            row.digitizer_name = i[3]
            row.start_date = start_date
            row.status = i[8]
            row.latitude = i[9]
            row.longitude = i[10]
            row.elevation = i[11]
            row.response_path = i[14]  # not compared: its name holds the channel's position in the file
            for name, value in values.items():
                setattr(row, name, value)
            db.add(row)
            db.flush()
            kept.add(row.history_id)

        # Rows the metadata no longer lists: corrected or removed epochs, and duplicates of a kept row.
        not_listed = db.query(StasiunHistory).filter(
            StasiunHistory.stasiun_id == stasiun_id,
            StasiunHistory.history_id.notin_(list(kept)),
        )
        old_images.update(path for (path,) in not_listed.with_entities(StasiunHistory.response_path))
        removed = not_listed.delete(synchronize_session=False)

        # A real change of the metadata (open or closed rows) puts the station in the dashboard's
        # "Recent updates". Writing the same values again does not.
        if added or changed or removed:
            db.query(Stasiun).filter(Stasiun.stasiun_id == stasiun_id).update(
                {Stasiun.updated_at: func.now()}, synchronize_session=False)
        db.commit()
    except Exception:
        db.rollback()
        raise
    log.info("station %s history: %d rows kept (%d new, %d changed), %d removed",
             stasiun_code, len(kept), added, changed, removed)
    remove_unused_images(db, old_images)


def remove_unused_images(db, paths):
    """Delete response images that no history row uses any more (removed rows, renamed images)."""
    paths = {p for p in paths if p}
    if not paths:
        return
    used = {p for (p,) in db.query(StasiunHistory.response_path).filter(StasiunHistory.response_path.in_(paths))}
    db.rollback()  # end the read
    folder = os.path.realpath(core.STATIC_FOLDER)
    for path in paths - used:
        file_path = os.path.realpath(os.path.join(folder, os.path.basename(path)))
        if os.path.dirname(file_path) != folder:
            continue  # only files of the response folder
        try:
            os.remove(file_path)
        except FileNotFoundError:
            pass
        except OSError as e:
            log.warning("could not delete unused image %s: %s", file_path, e)












# import json

# def encode_complex_pairs(obj):
#     if isinstance(obj, complex):
#         return {"__type__": "complex", "re": float(obj.real), "im": float(obj.imag)}
#     raise TypeError(f"Not JSON-serializable: {type(obj).__name__}")

# def decode_complex_pairs(d):
#     if isinstance(d, dict) and d.get("__type__") == "complex":
#         return complex(d["re"], d["im"])
#     return d

# pz = {
#     '_pz_transfer_function_type': 'LAPLACE (RADIANS/SECOND)',
#     '_normalization_frequency': 0.1,
#     'normalization_factor': 63193.0,
#     '_zeros': [0j, 0j],
#     '_poles': [(-0.03702+0.03702j), (-0.03702-0.03702j),
#                (-177.72+177.72j), (-177.72-177.72j)],
#     'stage_sequence_number': 1,
#     'input_units': 'M/S',
#     'output_units': 'V',
#     'resource_id2': 'NRL/Geodevice/BBVS.120.1000/1',
#     'stage_gain': 1000.0,
#     'stage_gain_frequency': 0.1,
#     'name': 'NRL/Geodevice/BBVS.120.1000/1',
#     # ... other keys ...
# }

# # Dump → JSON
# s = json.dumps(pz, default=encode_complex_pairs, ensure_ascii=False)

# # Load ← JSON
# pz_back = json.loads(s, object_hook=decode_complex_pairs)
