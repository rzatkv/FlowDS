"""Excel / text / PDF reports (fa with Vazirmatn + reshaping, en)."""
import io
from pathlib import Path

from django.conf import settings

ASSETS = Path(settings.BASE_DIR) / "assets"
_font_registered = False


def _register_fonts():
    global _font_registered
    if _font_registered:
        return True
    try:
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        regular = ASSETS / "Vazirmatn-Regular.ttf"
        bold = ASSETS / "Vazirmatn-Bold.ttf"
        if not regular.exists() or not bold.exists():
            # Repo is text-only: fonts ship base64 and decode on first use.
            import base64
            from assets.fonts_b64 import VAZIRMATN_BOLD_B64, VAZIRMATN_REGULAR_B64
            ASSETS.mkdir(parents=True, exist_ok=True)
            regular.write_bytes(base64.b64decode(VAZIRMATN_REGULAR_B64))
            bold.write_bytes(base64.b64decode(VAZIRMATN_BOLD_B64))
        pdfmetrics.registerFont(TTFont("Vazirmatn", str(regular)))
        pdfmetrics.registerFont(TTFont("Vazirmatn-Bold", str(bold)))
        _font_registered = True
    except Exception:
        _font_registered = False
    return _font_registered


def _fa(text):
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display
        return get_display(arabic_reshaper.reshape(str(text)))
    except Exception:
        return str(text)


def make_xlsx(title, headers, rows):
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for row in rows:
        ws.append(row)
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 22
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def make_txt(title, headers, rows):
    lines = [title, " | ".join(headers), "-" * 80]
    lines += [" | ".join(str(c) for c in row) for row in rows]
    return ("\n".join(lines) + "\n").encode("utf-8")


def make_pdf(title, headers, rows, lang="fa"):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    has_font = _register_fonts()
    font = "Vazirmatn" if has_font else "Helvetica"
    bold = "Vazirmatn-Bold" if has_font else "Helvetica-Bold"
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), rightMargin=12 * mm, leftMargin=12 * mm,
                            topMargin=14 * mm, bottomMargin=14 * mm, title=title, author="FlowDS")

    def cell(text, style):
        value = _fa(text) if lang == "fa" else str(text)
        return Paragraph(value.replace("&", "&amp;"), style)

    title_style = ParagraphStyle("t", fontName=bold, fontSize=16, leading=22,
                                 alignment=2 if lang == "fa" else 0)
    head_style = ParagraphStyle("h", fontName=bold, fontSize=9, leading=13,
                                alignment=2 if lang == "fa" else 0, textColor=colors.white)
    body_style = ParagraphStyle("b", fontName=font, fontSize=9, leading=13,
                                alignment=2 if lang == "fa" else 0)
    if lang == "fa":
        headers = list(reversed(headers))
        rows = [list(reversed(r)) for r in rows]
    data = [[cell(h, head_style) for h in headers]]
    data += [[cell(c, body_style) for c in row] for row in rows]
    table = Table(data, repeatRows=1, hAlign="CENTER")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f3a5f")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b9c4d0")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#eef3f8")]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    doc.build([cell(title, title_style), Spacer(1, 6 * mm), table])
    return buf.getvalue()
