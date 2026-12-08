# # from typing import Annotated
from pydantic import BaseModel, Field
# from sqlalchemy.orm import Session
from fastapi import APIRouter, Depends, HTTPException, Path
from starlette import status
from helpers.helper import clear_static_images_only
from models.models import MetadataXMLPath, StasiunHistory, Stasiun
from databases.database import db_dependency
from core.save_to_db import get_station_history
import json
import logging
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
    try:
        for i in history_data:
            start_date = to_db_datetime(i[6])
            location_code = i[15]
            row = db.query(StasiunHistory).filter(
                StasiunHistory.stasiun_id == stasiun_id,
                StasiunHistory.channel == i[1],
                StasiunHistory.location_code == location_code,
                StasiunHistory.sensor_name == i[2],
                StasiunHistory.digitizer_name == i[3],
                StasiunHistory.start_date == start_date,
            ).first() or StasiunHistory(stasiun_id=stasiun_id)

            row.channel = i[1]
            row.location_code = location_code
            row.sensor_name = i[2]
            row.digitizer_name = i[3]
            row.total_gain = i[4]
            row.input_unit = i[5]
            row.start_date = start_date
            row.end_date = to_db_datetime(i[7])
            row.status = i[8]
            row.latitude = i[9]
            row.longitude = i[10]
            row.elevation = i[11]
            row.sampling_rate = i[12]
            row.paz = json.loads(json.dumps(i[13], default=encode_complex_pairs, ensure_ascii=False))
            row.response_path = i[14]
            db.add(row)
            db.flush()
            kept.add(row.history_id)

        # Rows the metadata no longer lists: corrected or removed epochs, and duplicates of a kept row.
        removed = db.query(StasiunHistory).filter(
            StasiunHistory.stasiun_id == stasiun_id,
            StasiunHistory.history_id.notin_(list(kept)),
        ).delete(synchronize_session=False)
        db.commit()
    except Exception:
        db.rollback()
        raise
    log.info("station %s history: %d rows kept, %d removed", stasiun_code, len(kept), removed)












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
