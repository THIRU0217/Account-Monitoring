from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from .. import excel
from ..core import audit, get_settings, today
from ..db import get_db
from ..models import User
from ..security import admin_user

router = APIRouter(prefix="/api/excel", tags=["excel"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_BYTES = 5 * 1024 * 1024


def _file(content: bytes, name: str) -> Response:
    return Response(content=content, media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/template")
def template(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return _file(excel.build_workbook(custom=get_settings(db)["customColumns"]), "MAS_import_template.xlsx")


@router.get("/export")
def export(db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    content = excel.export_workbook(db)
    audit(db, admin, "excel.export")
    db.commit()
    return _file(content, f"mas-accounts-export-{today()}.xlsx")


@router.post("/import")
def import_file(file: UploadFile = File(...), dry_run: bool = True,
                db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    """dry_run=true (the default) only reports what would happen."""
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "The file is larger than 5 MB. Split it into smaller files.")
    try:
        return excel.import_workbook(db, content, admin, dry_run)
    except excel.ImportFileError as e:
        db.rollback()
        raise HTTPException(400, str(e))
