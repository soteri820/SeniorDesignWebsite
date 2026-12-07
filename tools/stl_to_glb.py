"""Pack the SolidWorks STL export of the final wing assembly into one GLB.

Usage: python tools/stl_to_glb.py <stl_dir> <out.glb>

Each STL (exported in assembly coordinates, millimetres) becomes one named
node. Vertices are welded and stored in metres with uint32 indices; normals are
computed in the browser (creased) so the file stays small. Every node carries
extras: {part, category, centroid} for the exploded view.
"""
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

CATEGORIES = [
    (r"TertiaryElement", "tertiary"),
    (r"SecondaryElement", "secondary"),
    (r"PrimaryElement", "primary"),
    (r"CenterPiece", "center"),
    (r"Rib", "rib"),
    (r"Walls", "wall"),
    (r"Dowel", "dowel"),
]


def read_stl(path: Path) -> np.ndarray:
    data = path.read_bytes()
    n = struct.unpack_from("<I", data, 80)[0]
    if 84 + n * 50 == len(data):
        rec = np.frombuffer(data, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), count=n, offset=84)
        return rec["v"].reshape(-1, 3).astype(np.float64)
    verts = re.findall(rb"vertex\s+(\S+)\s+(\S+)\s+(\S+)", data)
    return np.array(verts, dtype=np.float64)


def weld(tri_verts: np.ndarray):
    q = np.round(tri_verts / 1e-4).astype(np.int64)
    _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return tri_verts[idx], inv.reshape(-1).astype(np.uint32)


def main(stl_dir: str, out: str):
    files = sorted(Path(stl_dir).glob("*.STL"))
    bin_chunks, buffer_views, accessors, meshes, nodes = [], [], [], [], []
    offset = 0

    def add_view(arr: np.ndarray, target: int) -> int:
        nonlocal offset
        b = arr.tobytes()
        pad = (-len(b)) % 4
        bin_chunks.append(b + b"\0" * pad)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(b), "target": target})
        offset += len(b) + pad
        return len(buffer_views) - 1

    for f in files:
        part = f.stem.split(" - ", 1)[-1].strip()
        cat = next((c for pat, c in CATEGORIES if re.search(pat, part)), "other")
        pos, ind = weld(read_stl(f))
        pos = (pos / 1000.0).astype(np.float32)  # mm -> m
        pv = add_view(pos, 34962)
        accessors.append({"bufferView": pv, "componentType": 5126, "count": len(pos), "type": "VEC3",
                          "min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
        pa = len(accessors) - 1
        iv = add_view(ind, 34963)
        accessors.append({"bufferView": iv, "componentType": 5125, "count": len(ind), "type": "SCALAR"})
        ia = len(accessors) - 1
        meshes.append({"name": part, "primitives": [{"attributes": {"POSITION": pa}, "indices": ia}]})
        centroid = ((pos.min(0) + pos.max(0)) / 2).round(5).tolist()
        nodes.append({"name": part, "mesh": len(meshes) - 1,
                      "extras": {"part": part, "category": cat, "centroid": centroid}})
        print(f"{part:42s} {cat:9s} verts={len(pos):6d} tris={len(ind)//3:6d}")

    binary = b"".join(bin_chunks)
    gltf = {
        "asset": {"version": "2.0", "generator": "stl_to_glb.py (SolidWorks 2026 STL export)"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes, "meshes": meshes, "accessors": accessors,
        "bufferViews": buffer_views, "buffers": [{"byteLength": len(binary)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(out, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(binary), 0x004E4942) + binary)
    print(f"wrote {out}: {total/1e6:.2f} MB, {len(nodes)} parts")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
