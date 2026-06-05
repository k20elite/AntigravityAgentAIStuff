import os
import shutil
from PIL import Image, ImageFilter

def main():
    # Use relative paths within the project folder
    base_dir = os.path.dirname(os.path.abspath(__file__))
    dest_dir = os.path.join(base_dir, "src", "assets")
    os.makedirs(dest_dir, exist_ok=True)
    
    # Original image name
    src_path = os.path.join(dest_dir, "original_bg.png")
    
    if not os.path.exists(src_path):
        print(f"Note: original_bg.png not found at {src_path}. Skipping preprocessing.")
        return
        
    print(f"Processing background from {src_path}")
    
    # Load image for processing
    img = Image.open(src_path).convert("RGBA")
    width, height = img.size
    
    # We want to paint out the crystal.
    # The crystal is roughly in the bounding box:
    # X from 250 to 770
    # Y from 140 to 310
    
    x0, x1 = 250, 770
    y0, y1 = 140, 310
    
    pixels = img.load()
    
    # Create a copy to read from and modify
    out_img = img.copy()
    out_pixels = out_img.load()
    
    # Simple image inpainting:
    # For each pixel (x, y) in the crystal area, we interpolate:
    # 1. Horizontally from x0-10 and x1+10
    # 2. Vertically from y0-10 and y1+10 (to capture the light shaft from top and floor reflection from bottom)
    # We combine them with a weight that favors vertical interpolation in the center (where the light shaft is)
    # and horizontal interpolation near the edges.
    
    for y in range(y0, y1):
        for x in range(x0, x1):
            # Normalised coordinates inside the box
            tx = (x - x0) / (x1 - x0)
            ty = (y - y0) / (y1 - y0)
            
            # Left & right border samples
            left_color = pixels[max(0, x0 - 15), y]
            right_color = pixels[min(width - 1, x1 + 15), y]
            
            # Top & bottom border samples
            top_color = pixels[x, max(0, y0 - 15)]
            bottom_color = pixels[x, min(height - 1, y1 + 15)]
            
            # Horizontal interpolation
            h_r = int((1.0 - tx) * left_color[0] + tx * right_color[0])
            h_g = int((1.0 - tx) * left_color[1] + tx * right_color[1])
            h_b = int((1.0 - tx) * left_color[2] + tx * right_color[2])
            
            # Vertical interpolation
            v_r = int((1.0 - ty) * top_color[0] + ty * bottom_color[0])
            v_g = int((1.0 - ty) * top_color[1] + ty * bottom_color[1])
            v_b = int((1.0 - ty) * top_color[2] + ty * bottom_color[2])
            
            # Weighting: in the horizontal center (around x = 512, tx = 0.5), the light shaft dominates.
            # So we use more of the vertical interpolation (which brings the light rays down).
            # Near the sides (tx -> 0 or tx -> 1), we use more of the horizontal interpolation (which matches the dark pillars/cave).
            
            # Let's make the vertical weight look like a gaussian curve centered at 0.5
            dist_center = abs(tx - 0.5) * 2.0  # 0 at center, 1 at sides
            v_weight = max(0.0, 1.0 - dist_center) # 1 at center, 0 at sides
            v_weight = v_weight ** 2.0 # sharpen the peak
            
            # Combine colors
            r = int(v_weight * v_r + (1.0 - v_weight) * h_r)
            g = int(v_weight * v_g + (1.0 - v_weight) * h_g)
            b = int(v_weight * v_b + (1.0 - v_weight) * h_b)
            
            out_pixels[x, y] = (r, g, b, 255)
            
    # Apply a local box blur to the inpainted region to smooth out any interpolation artifacts
    # We do this by cropping the region, blurring it, and pasting it back
    box = (x0, y0, x1, y1)
    region = out_img.crop(box)
    region_blurred = region.filter(ImageFilter.GaussianBlur(radius=8))
    out_img.paste(region_blurred, box)
    
    # Save the processed image
    processed_path = os.path.join(dest_dir, "cave_bg.png")
    out_img.save(processed_path)
    print(f"Saved processed background to {processed_path}")

if __name__ == "__main__":
    main()
