"""Draw kingship's geometric K icon using only the Python standard library."""
from pathlib import Path
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
POLYGONS = [
    [(30, 28), (43, 28), (43, 100), (30, 100)],
    [(42, 61), (76, 28), (94, 28), (56, 65), (94, 100), (75, 100), (42, 70)],
    [(82, 15), (111, 15), (111, 44), (103, 44), (103, 29), (86, 46), (80, 40), (97, 23), (82, 23)],
]


def inside(x, y, polygon):
    result = False
    previous = polygon[-1]
    for point in polygon:
        a, b = previous, point
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            result = not result
        previous = point
    return result


def chunk(kind, value):
    return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', zlib.crc32(kind + value))


def generate(size):
    rows = bytearray()
    samples = 3
    for y in range(size):
        rows.append(0)
        for x in range(size):
            totals = [0, 0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    px = (x + (sx + .5) / samples) * 128 / size
                    py = (y + (sy + .5) / samples) * 128 / size
                    dx = max(18 - px, 0, px - 110)
                    dy = max(18 - py, 0, py - 110)
                    if dx * dx + dy * dy <= 18 * 18:
                        color = (216, 236, 155, 255) if any(inside(px, py, shape) for shape in POLYGONS) else (24, 63, 55, 255)
                        for i, value in enumerate(color):
                            totals[i] += value
            alpha = totals[3] / (samples * samples)
            rgb = [round(value * 255 / totals[3]) if totals[3] else 0 for value in totals[:3]]
            rows.extend([*rgb, round(alpha)])
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')
    (ROOT / 'icons' / f'icon-{size}.png').write_bytes(png)


if __name__ == '__main__':
    (ROOT / 'icons').mkdir(exist_ok=True)
    for dimension in (16, 32, 48, 128):
        generate(dimension)
