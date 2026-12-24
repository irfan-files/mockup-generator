from PIL import Image
from server.renderer.mockup_engine import render_flat_2d_mockup


def test_camera_cutout_preserves_reference_pixels():
    profile = {
        "brand": "Apple",
        "model": "Test Demo",
        "canvas": {"width": 400, "height": 800},
        "body": {"x": 0.1, "y": 0.05, "width": 0.8, "height": 0.9, "corner_radius": 0.06},
        "cutouts": [
            {"type": "circle", "name": "cam_1", "x": 0.3, "y": 0.15, "radius": 0.06}
        ],
    }

    # Bright red artwork vs pure blue reference photo
    artwork = Image.new("RGBA", (400, 800), (220, 20, 20, 255))
    reference = Image.new("RGBA", (400, 800), (20, 60, 220, 255))

    result = render_flat_2d_mockup(profile, artwork, reference, output_size=(400, 800))

    # Center of camera cutout must reveal blue reference photo, not red artwork
    cam_px = result.getpixel((int(0.3 * 400), int(0.15 * 800)))
    assert cam_px[2] > cam_px[0], f"Camera cutout was covered by artwork: {cam_px}"

    # Center of rear body must show red artwork
    body_px = result.getpixel((200, 480))
    assert body_px[0] > body_px[2], f"Body was not covered by artwork: {body_px}"

    # Corner outside body must stay white studio background
    corner_px = result.getpixel((5, 5))
    assert corner_px[:3] == (255, 255, 255), f"Background corrupted: {corner_px}"
