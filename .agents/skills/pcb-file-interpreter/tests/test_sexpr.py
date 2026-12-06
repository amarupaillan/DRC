"""Parser de S-expressions: corrección, desplazamientos y límites."""
import unittest

import support  # noqa: F401
from pcbfi.sexpr import Atom, Node, SExprError, fmt_num, parse, peek_tag


class ParseTests(unittest.TestCase):
    def test_atoms_strings_and_escapes(self):
        root = parse('(a 1 -2.5 "con espacio" "comilla \\" y barra \\\\" (b c))')
        self.assertEqual(root.tag, "a")
        self.assertEqual(root.atoms(), ["1", "-2.5", "con espacio", 'comilla " y barra \\'])
        self.assertEqual(root.find("b").atoms(), ["c"])
        self.assertTrue(root.children[3].quoted)
        self.assertFalse(root.children[1].quoted)

    def test_offsets_point_at_original_text(self):
        text = '(kicad_pcb\n  (segment (width 0.15) (uuid "u-1")))'
        root = parse(text)
        width = root.find("segment").find("width")
        atom = width.children[1]
        self.assertIsInstance(atom, Atom)
        self.assertEqual(text[atom.start:atom.end], "0.15")
        self.assertEqual(text[width.start:width.end], "(width 0.15)")
        self.assertEqual(text[root.start:root.end], text)

    def test_quoted_tag_is_not_a_tag(self):
        self.assertIsNone(parse('("kicad_pcb" 1)').tag)

    def test_error_codes(self):
        cases = {
            "": "empty", "   \n": "empty", "texto suelto": "not_a_list", "(a (b)": "unbalanced", "(a))": "unbalanced",
            '(a "sin cerrar)': "unterminated_string", "(a) (b)": "trailing_data", "(a) x": "trailing_data",
        }
        for text, code in cases.items():
            with self.subTest(text=text):
                with self.assertRaises(SExprError) as cm:
                    parse(text)
                self.assertEqual(cm.exception.code, code)

    def test_limits_are_enforced_without_recursion(self):
        with self.assertRaises(SExprError) as cm:
            parse("(" * 200000 + ")" * 200000)
        self.assertEqual(cm.exception.code, "too_deep")
        with self.assertRaises(SExprError) as cm:
            parse("(a " + "x " * 5000 + ")", max_nodes=1000)
        self.assertEqual(cm.exception.code, "too_many_nodes")
        with self.assertRaises(SExprError) as cm:
            parse("(a " + "x" * 2000 + ")", max_bytes=1000)
        self.assertEqual(cm.exception.code, "too_large")

    def test_depth_within_limit_parses(self):
        root = parse("(" * 200 + ")" * 200)
        depth, n = 1, root
        while n.subnodes():
            n = n.subnodes()[0]
            depth += 1
        self.assertEqual(depth, 200)

    def test_long_string_is_linear(self):
        # Una cadena larga sin cerrar no debe colgar ni agotar memoria.
        with self.assertRaises(SExprError) as cm:
            parse('(a "' + "x" * 2_000_000)
        self.assertEqual(cm.exception.code, "unterminated_string")

    def test_walk_and_flags(self):
        root = parse("(via blind (at 1 2) (layers F.Cu B.Cu))")
        self.assertTrue(root.has_flag("blind"))
        self.assertFalse(root.has_flag("micro"))
        self.assertEqual([n.tag for n in root.walk()], ["via", "at", "layers"])
        self.assertIsInstance(root, Node)

    def test_peek_tag_and_number_format(self):
        self.assertEqual(peek_tag("﻿  (kicad_sch (version 1))"), "kicad_sch")
        self.assertIsNone(peek_tag("G04 gerber*"))
        self.assertEqual(fmt_num(0.25), "0.25")
        self.assertEqual(fmt_num(120.0), "120")
        self.assertEqual(fmt_num(-0.0000001), "0")
        self.assertEqual(fmt_num(1.23456789), "1.234568")


if __name__ == "__main__":
    unittest.main()
