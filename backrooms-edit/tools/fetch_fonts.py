# Downloads the four Google Fonts (OFL) used by the text layer into ../fonts/
import re, subprocess, os
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '..', 'fonts')
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
css = ''
for fam in ['Anton', 'VT323', 'Instrument+Serif:ital@0;1']:
    css += subprocess.run(['curl', '-s', '-A', UA, f'https://fonts.googleapis.com/css2?family={fam}&display=block'], capture_output=True, text=True).stdout
for subset, body in re.findall(r'/\* (.*?) \*/\s*@font-face \{(.*?)\}', css, re.S):
    if subset.strip() != 'latin': continue
    fam = re.search(r"font-family: '(.*?)'", body).group(1); style = re.search(r"font-style: (\w+)", body).group(1)
    weight = re.search(r"font-weight: (\d+)", body).group(1); url = re.search(r"url\((.*?)\)", body).group(1)
    subprocess.run(['curl', '-s', '-o', os.path.join(out, f"{fam.replace(' ', '')}-{style}-{weight}.woff2"), url], check=True)
print('fonts ok')
