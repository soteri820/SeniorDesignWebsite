"""Copy curated CONTEXT media into public/media at web sizes.

Usage: python tools/prep_media.py [group ...]   (e.g. "fea"; default: all)
Photos are EXIF-rotated, resized to <=1800px on the long edge and saved as
JPEG q82 (PNG for CAD line drawings). Videos are copied as-is.
"""
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "CONTEXT"
OUT = ROOT / "public" / "media"
MAX = 1800

# (source relative to CONTEXT, output name)
FILES = {
    "cfd": sorted(p.relative_to(SRC).as_posix() for p in (SRC / "CFD Images").glob("*.jpeg")),
    "fea": sorted(p.relative_to(SRC).as_posix() for p in (SRC / "FEA Images").glob("*.png")),
    "cad": [
        "RinUploads/6_1_Initial_Freeform.webp",
        "RinUploads/9_20_Initial_ExplodedView.png",
        "RinUploads/10_27_Assembly_Wireframe.png",
        "RinUploads/10_27_Secondary_elem.jpg",
        "RinUploads/10_27_ShellCutaway.png",
        "RinUploads/10_27_SideFoil_Dowels.png",
        "RinUploads/10_31_Revision.png",
        "RinUploads/image (2).webp",
        "RinUploads/image (4).webp",
        "RinUploads/Screenshot 2026-11-22 112616.png",
        "RinUploads/Screenshot 2026-11-22 112727.png",
        "RinUploads/Screenshot 2026-11-22 112944.png",
        "iOSUploads/IMG_1254.PNG",
        "iOSUploads/IMG_1256.PNG",
        "iOSUploads/IMG_1258.PNG",
        "iOSUploads/image.PNG",
    ],
    "build": [
        "RinUploads/IMG_1121.JPEG",
        "iOSUploads/IMG_3340.jpg",
        "iOSUploads/81488845967__763E6C0B-E211-41CD-8851-8591D55A16E5.jpg",
        "iOSUploads/81488855179__4DC4E2DB-F958-4B48-BDDB-D6920D9B810A.jpg",
        "RinUploads/IMG_1147.JPEG",
        "iOSUploads/IMG_3402.jpg",
        "RinUploads/IMG_1201.webp",
        "RinUploads/IMG_1202.webp",
        "iOSUploads/IMG_3711.jpg",
        "iOSUploads/IMG_1228.jpg",
        "iOSUploads/IMG_3776.jpg",
        "iOSUploads/IMG_3796.jpg",
        "iOSUploads/IMG_3777.jpg",
        "iOSUploads/IMG_3779.jpg",
        "iOSUploads/IMG_1233.jpg",
        "iOSUploads/IMG_3512.jpg",
        "iOSUploads/IMG_3514.jpg",
        "iOSUploads/IMG_3515.jpg",
        "iOSUploads/IMG_3517(1).jpg",
        "iOSUploads/IMG_3522.jpg",
        "iOSUploads/IMG_1235.jpg",
        "iOSUploads/IMG_1237.jpg",
        "iOSUploads/IMG_1240.jpg",
        "RinUploads/81794485825__346279D9-1A79-463C-B232-FB231F6E871F.webp",
        "iOSUploads/IMG_3828.jpg",
        "iOSUploads/IMG_3826.jpg",
        "iOSUploads/IMG_3831.jpg",
        "iOSUploads/IMG_3844.jpg",
        "iOSUploads/IMG_1248.jpg",
        "iOSUploads/IMG_3913.jpg",
        "iOSUploads/IMG_1226.jpg",
    ],
}
VIDEOS = ["FinalAssemblyVids/SD_Assem_10_31_ISO.mp4", "FinalAssemblyVids/SD_Assem_FRONT_10_31.mp4"]


def slug(name: str) -> str:
    stem = Path(name).stem
    keep = "".join(c if c.isalnum() or c in "-_" else "-" for c in stem)
    return keep.strip("-").lower()


def main(only=None):
    for group, items in FILES.items():
        if only and group not in only:
            continue
        d = OUT / group
        d.mkdir(parents=True, exist_ok=True)
        for rel in items:
            src = SRC / rel
            im = ImageOps.exif_transpose(Image.open(src))
            im.thumbnail((MAX, MAX), Image.LANCZOS)
            lineart = group in ("cad", "fea") and src.suffix.lower() == ".png" and "IMG" not in src.name
            if lineart:
                dst = d / (slug(rel) + ".png")
                im.save(dst, optimize=True)
            else:
                dst = d / (slug(rel) + ".jpg")
                im.convert("RGB").save(dst, quality=82, optimize=True, progressive=True)
            print(f"{group}/{dst.name}  {im.size[0]}x{im.size[1]}  {dst.stat().st_size//1024} KB")
    if only and "video" not in only:
        return
    vd = OUT / "video"
    vd.mkdir(parents=True, exist_ok=True)
    for rel in VIDEOS:
        shutil.copy2(SRC / rel, vd / Path(rel).name)
        print("video/" + Path(rel).name)


if __name__ == "__main__":
    main(set(sys.argv[1:]) or None)
