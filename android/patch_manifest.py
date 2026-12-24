"""Android 12 wants BLUETOOTH_SCAN, and Android 13 NEARBY_WIFI_DEVICES, to carry
usesPermissionFlags="neverForLocation"; otherwise they also ask for the phone's location. The platform package in Ubuntu
is older than that attribute, so aapt cannot write it. The manifest uses
android:priority="65536" in its place, and this renames the attribute in the
finished binary: Android reads attributes by number, not by name."""
import struct, sys, zipfile, shutil

PRIORITY, USES_PERMISSION_FLAGS = 0x0101001C, 0x01010644

def patch(xml: bytes) -> bytes:
    data, at, hits = bytearray(xml), 8, 0
    while at < len(data):
        kind, _, size = struct.unpack_from('<HHI', data, at)
        if kind == 0x0180:  # the table of attribute numbers
            for i in range(at + 8, at + size, 4):
                if struct.unpack_from('<I', data, i)[0] == PRIORITY:
                    struct.pack_into('<I', data, i, USES_PERMISSION_FLAGS)
                    hits += 1
        at += size
    assert hits == 1, hits
    return bytes(data)

apk = sys.argv[1]
with zipfile.ZipFile(apk) as src, zipfile.ZipFile(apk + '.new', 'w') as dst:
    for item in src.infolist():
        body = src.read(item)
        if item.filename == 'AndroidManifest.xml':
            body = patch(body)
        dst.writestr(item, body, compress_type=item.compress_type)
shutil.move(apk + '.new', apk)
