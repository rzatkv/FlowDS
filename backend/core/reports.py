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


def _fa_wrapped(text, font_name, font_size, width):
    """Reshape Persian text line by line for reportlab.

    Reshaping a whole paragraph at once makes reportlab wrap the
    visual (RTL) string left-to-right, which reverses the line
    order. Wrap the logical text by measured width first, then
    reshape each line on its own and join with <br/>.
    """
    from reportlab.pdfbase.pdfmetrics import stringWidth

    lines = []
    for chunk in str(text).split("\n"):
        current = ""
        for word in chunk.split(" "):
            candidate = f"{current} {word}".strip()
            # 0.96: keep each pre-wrapped line safely inside the
            # frame so reportlab never re-wraps it (which would push
            # the first logical word onto its own line).
            if current and stringWidth(_fa(candidate), font_name, font_size) > width * 0.96:
                lines.append(current)
                current = word
            else:
                current = candidate
        lines.append(current)
    return "<br/>".join(_fa(line) for line in lines)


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


def make_api_docs_pdf(payload, lang="fa"):
    """Full web-service docs PDF: intro, Bearer auth, permissions, every
    endpoint with description, request/response samples, curl sample, errors.
    fa is RTL with Vazirmatn; code/JSON blocks stay LTR monospace."""
    import json as _json

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import (HRFlowable, KeepTogether, Paragraph,
                                    SimpleDocTemplate, Spacer, Table, TableStyle)

    fa = lang == "fa"
    has_font = _register_fonts()
    font = "Vazirmatn" if has_font else "Helvetica"
    bold = "Vazirmatn-Bold" if has_font else "Helvetica-Bold"
    align = 2 if fa else 0
    title = "مستندات وب‌سرویس FlowDS" if fa else "FlowDS Web Service API Documentation"
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, rightMargin=16 * mm, leftMargin=16 * mm,
                            topMargin=16 * mm, bottomMargin=16 * mm, title=title, author="FlowDS")
    st = {
        "title": ParagraphStyle("dt", fontName=bold, fontSize=19, leading=26, alignment=align),
        "h": ParagraphStyle("dh", fontName=bold, fontSize=14, leading=20, alignment=align,
                            spaceBefore=10, spaceAfter=4, textColor=colors.HexColor("#1f3a5f")),
        "h3": ParagraphStyle("dh3", fontName=bold, fontSize=11, leading=16, alignment=align,
                             spaceBefore=8, spaceAfter=3),
        "body": ParagraphStyle("db", fontName=font, fontSize=10.5, leading=17, alignment=align),
        "code": ParagraphStyle("dc", fontName="Courier", fontSize=8.5, leading=12, alignment=0,
                               leftIndent=6, textColor=colors.HexColor("#10233b")),
        "cell": ParagraphStyle("dcell", fontName=font, fontSize=9.5, leading=14, alignment=align),
        "cellb": ParagraphStyle("dcellb", fontName=bold, fontSize=9.5, leading=14, alignment=align,
                                textColor=colors.white),
        "mono": ParagraphStyle("dmono", fontName="Courier", fontSize=9, leading=13, alignment=0),
    }

    def esc(text):
        return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def para(text, style="body", width=None):
        if fa:
            style_obj = st[style]
            value = _fa_wrapped(text, style_obj.fontName, style_obj.fontSize,
                                width or doc.width)
            return Paragraph("<br/>".join(esc(part) for part in value.split("<br/>")),
                             style_obj)
        return Paragraph(esc(text).replace("\n", "<br/>"), st[style])

    def code_block(text):
        lines = [Paragraph(esc(ln).replace(" ", "&nbsp;") or "&nbsp;", st["code"])
                 for ln in str(text).splitlines()]
        # One row per line so long samples split across pages instead
        # of leaving half a page empty.
        table = Table([[line] for line in lines], colWidths=[doc.width])
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#eef3f8")),
            ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#b9c4d0")),
            ("TOPPADDING", (0, 0), (-1, 0), 6), ("BOTTOMPADDING", (0, -1), (-1, -1), 6),
            ("TOPPADDING", (0, 1), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -2), 0),
            ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        return table

    def data_table(headers, rows, widths):
        if fa:
            headers = list(reversed(headers))
            rows = [list(reversed(r)) for r in rows]
            widths = list(reversed(widths))
        data = [[para(h, "cellb", width=w - 12) for h, w in zip(headers, widths)]]
        for row in rows:
            cells = []
            for c, w in zip(row, widths):
                if fa and not str(c).isascii():
                    cells.append(para(c, "cell", width=w - 12))
                elif fa:
                    cells.append(Paragraph(esc(c), st["mono"]))
                else:
                    cells.append(Paragraph(esc(c), st["cell"]))
            data.append(cells)
        table = Table(data, colWidths=widths, repeatRows=1, hAlign="CENTER")
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f3a5f")),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b9c4d0")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#eef3f8")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        return table

    L = (lambda fa_text, en_text: fa_text if fa else en_text)
    story = [para(title, "title"), Spacer(1, 4 * mm),
             para(payload["intro"][lang]), Spacer(1, 3 * mm),
             para(L("آدرس پایه:", "Base URL:") + " " + payload["base_url"]),
             para(L("احراز هویت", "Authentication"), "h"),
             para(payload["auth_text"][lang]), Spacer(1, 2 * mm),
             code_block("Authorization: Bearer <token>")]
    if payload.get("lifecycle"):
        story += [para(L("دوره و وضعیت سرویس", "Service period and status"), "h"),
                  para(payload["lifecycle"][lang])]
    story += [
             para(L("دسترسی‌ها", "Permissions"), "h"),
             para(L("هر کلید وب‌سرویس یک نقش دارد و فقط متدهایی را می‌تواند صدا بزند که دسترسی آن‌ها در نقشش باشد.",
                    "Each web-service key has a role and may call only the methods whose permission is in that role.")),
             Spacer(1, 2 * mm),
             data_table([L("دسترسی", "Permission"), L("توضیح", "Description")],
                        [[code, fa_desc if fa else en_desc]
                         for code, fa_desc, en_desc in payload["permissions"]],
                        [doc.width * 0.38, doc.width * 0.62]),
             para(L("متدها", "Methods"), "h")]
    for e in payload["endpoints"]:
        story.append(KeepTogether([
            para(e["title_fa"] if fa else e["title_en"], "h3"),
            code_block(f"{e['method']} {e['path']}"),
            Spacer(1, 1.5 * mm),
            # Label in the document language (the fa PDF is fully
            # Persian); only the permission code itself stays Latin.
            para(L("دسترسی لازم: ", "Required permission: ") + e["permission"]),
            Spacer(1, 1.5 * mm),
            para(e.get("desc_fa" if fa else "desc_en", "")),
        ]))
        if e.get("request") is not None:
            story += [para(L("نمونه درخواست", "Request sample"), "h3"),
                      code_block(_json.dumps(e["request"], ensure_ascii=False, indent=2))]
        story += [para(L("نمونه پاسخ", "Response sample"), "h3"),
                  code_block(_json.dumps(e["response"], ensure_ascii=False, indent=2)),
                  para(L("نمونه کد (curl)", "Code sample (curl)"), "h3"),
                  code_block(e["samples"]["curl"]), Spacer(1, 3 * mm), HRFlowable(width="100%")]
    story += [para(L("خطاها", "Errors"), "h"),
              data_table([L("کد", "Code"), L("توضیح", "Description")],
                         [[code, fa_desc if fa else en_desc]
                          for code, fa_desc, en_desc in payload["errors"]],
                         [doc.width * 0.30, doc.width * 0.70]),
              Spacer(1, 3 * mm), para(payload["notes"][lang])]
    doc.build(story)
    return buf.getvalue()
