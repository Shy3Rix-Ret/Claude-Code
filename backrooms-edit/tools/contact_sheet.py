import sys, glob
from PIL import Image, ImageDraw, ImageFont
files = sorted(glob.glob(sys.argv[1] + '/f*.jpg'))
per = int(sys.argv[3]) if len(sys.argv) > 3 else 10
s = 0.25
for si in range(0, len(files), per):
    chunk = files[si:si+per]
    ims = [Image.open(f) for f in chunk]
    w, h = int(1080*s), int(1920*s)
    cols = min(per, 10) if per <= 10 else per//2
    rows = (len(ims)+cols-1)//cols
    out = Image.new('RGB', (w*cols, h*rows), 'black')
    d = ImageDraw.Draw(out)
    for i, (im, f) in enumerate(zip(ims, chunk)):
        x, y = (i % cols)*w, (i//cols)*h
        out.paste(im.resize((w, h)), (x, y))
        fr = int(f.split('/f')[-1][:5])
        d.rectangle([x, y, x+150, y+24], fill='black'); d.text((x+4, y+4), f'f{fr} t={fr/30:.2f} b={(fr/30-0.035)/0.3702:.1f}', fill='yellow')
    out.save(f'{sys.argv[2]}_{si//per}.jpg', quality=88)
    print(f'{sys.argv[2]}_{si//per}.jpg')
