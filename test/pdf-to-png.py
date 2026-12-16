import sys, pypdfium2 as pdfium
pdf = pdfium.PdfDocument(sys.argv[1]); scale=float(sys.argv[3]) if len(sys.argv)>3 else 1.2
for i in range(len(pdf)):
    pg = pdf[i]; img = pg.render(scale=scale).to_pil(); img.save(f"{sys.argv[2]}-{i+1}.png")
    print(i+1, pg.get_size())
