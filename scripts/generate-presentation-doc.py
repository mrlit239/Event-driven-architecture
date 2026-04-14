import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_PARAGRAPH_ALIGNMENT
from docx.oxml.ns import qn
from docx.shared import Inches, Pt


ROOT = Path(r"C:\Users\thanh\OneDrive\Documents\code\Demo_event-driven")
DEFAULT_SOURCE = ROOT / "docs" / "KICH-BAN-THUYET-TRINH-DEMO.md"
DEFAULT_OUTPUT = ROOT / "docs" / "KICH-BAN-THUYET-TRINH-DEMO.docx"


def set_font(run, size=12, bold=False, italic=False):
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic


def add_centered_title(doc: Document, text: str):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_PARAGRAPH_ALIGNMENT.CENTER
    run = paragraph.add_run(text)
    set_font(run, size=18, bold=True)


def add_centered_subtitle(doc: Document, text: str):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_PARAGRAPH_ALIGNMENT.CENTER
    run = paragraph.add_run(text)
    set_font(run, size=12, italic=True)


def add_normal_paragraph(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Normal")
    run = paragraph.add_run(text)
    set_font(run)


def add_bullet(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Normal")
    paragraph.paragraph_format.left_indent = Inches(0.25)
    paragraph.paragraph_format.first_line_indent = Inches(-0.18)
    run = paragraph.add_run(f"\u2022 {text}")
    set_font(run)


def add_quote(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Normal")
    paragraph.paragraph_format.left_indent = Inches(0.35)
    paragraph.paragraph_format.right_indent = Inches(0.15)
    run = paragraph.add_run(text)
    set_font(run, italic=True)


def add_numbered(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Normal")
    paragraph.paragraph_format.left_indent = Inches(0.25)
    paragraph.paragraph_format.first_line_indent = Inches(-0.18)
    run = paragraph.add_run(text)
    set_font(run)


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUTPUT

    lines = source.read_text(encoding="utf-8").splitlines()

    doc = Document()
    section = doc.sections[0]
    section.top_margin = Inches(0.8)
    section.bottom_margin = Inches(0.8)
    section.left_margin = Inches(0.9)
    section.right_margin = Inches(0.9)

    styles = doc.styles
    styles["Normal"].font.name = "Times New Roman"
    styles["Normal"]._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    styles["Normal"].font.size = Pt(12)
    styles["Heading 1"].font.name = "Times New Roman"
    styles["Heading 1"]._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    styles["Heading 1"].font.size = Pt(16)
    styles["Heading 1"].font.bold = True
    styles["Heading 2"].font.name = "Times New Roman"
    styles["Heading 2"]._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    styles["Heading 2"].font.size = Pt(13)
    styles["Heading 2"].font.bold = True

    first_heading_used = False
    subtitle_used = False

    for raw_line in lines:
        line = raw_line.strip()

        if not line:
            continue

        if line.startswith("# "):
            if not first_heading_used:
                add_centered_title(doc, line[2:].strip())
                first_heading_used = True
            else:
                doc.add_heading(line[2:].strip(), level=1)
            continue

        if first_heading_used and not subtitle_used and not line.startswith(("## ", "### ", "- ", "> ", "1.", "2.", "3.", "4.", "5.", "6.", "7.", "8.", "9.")):
            add_centered_subtitle(doc, line)
            subtitle_used = True
            continue

        if line.startswith("## "):
            doc.add_heading(line[3:].strip(), level=1)
            continue

        if line.startswith("### "):
            doc.add_heading(line[4:].strip(), level=2)
            continue

        if line.startswith("- "):
            add_bullet(doc, line[2:].strip())
            continue

        if line.startswith("> "):
            add_quote(doc, line[2:].strip())
            continue

        if len(line) > 2 and line[0].isdigit() and line[1] == ".":
            add_numbered(doc, line)
            continue

        add_normal_paragraph(doc, line)

    doc.save(output)
    print(output)


if __name__ == "__main__":
    main()
