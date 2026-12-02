#!/bin/sh
# Makes the right-sized copies of each photo that the page loads.
# Run it on a Mac, from the repository folder, after adding or changing a photo in images/:
#   sh tools/make-images.sh
# It needs cwebp (brew install webp). The copies carry no location data.
mkdir -p images/web
for photo in images/*.jpg; do
  name=$(basename "$photo" .jpg)
  full=$(sips -g pixelWidth "$photo" | awk '/pixelWidth/{print $2}')
  for width in 480 800 1200 1600 2400 "$full"; do
    # Skip sizes larger than the photo, and sizes within 15% of its full width.
    [ "$width" != "$full" ] && [ $((width * 100)) -gt $((full * 85)) ] && continue
    out="images/web/$name-$width.webp"
    [ -f "$out" ] || cwebp -quiet -q 80 -resize "$width" 0 "$photo" -o "$out"
  done
done
