import os
import unittest

os.environ.setdefault("JWT_SECRET_KEY", "rag-test-secret")

import tiktoken

from app.rag import PDFExtractionError, extract_pdf_text, split_text_into_chunks


def make_text_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n"
        + stream
        + b"\nendstream",
    ]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")

    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode()
    )
    return bytes(pdf)


class RagPipelineTests(unittest.TestCase):
    def test_chunks_respect_size_and_overlap(self) -> None:
        encoding = tiktoken.get_encoding("cl100k_base")
        chunks = split_text_into_chunks(" word" * 1200)
        encoded_chunks = [encoding.encode(chunk) for chunk in chunks]

        self.assertEqual(len(chunks), 3)
        self.assertTrue(all(len(chunk) <= 500 for chunk in encoded_chunks))
        self.assertEqual(encoded_chunks[0][-50:], encoded_chunks[1][:50])

    def test_non_pdf_data_is_rejected(self) -> None:
        with self.assertRaises(PDFExtractionError):
            extract_pdf_text(b"not a PDF")

    def test_pdf_text_is_extracted(self) -> None:
        text = extract_pdf_text(make_text_pdf("DocuChat extracts this sentence."))

        self.assertIn("DocuChat extracts this sentence.", text)


if __name__ == "__main__":
    unittest.main()
