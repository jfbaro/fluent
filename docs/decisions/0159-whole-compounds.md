# 0159 Keep compounds together

Accepted on 16 December 2026. Amends [0060](0060-words-stay-whole.md).

0060 allowed a break after an existing hyphen. The owner saw “pressure-test” on two lines in Listen.
A compound should read as one word, including when the text is enlarged.

The learner and admin now show a nonbreaking hyphen inside words, including translated copy and newly
displayed prose. The shared fitter applies it before measuring. Ordinary text uses the same rule on changed
text nodes, without measuring or watching gestures. Copying a displayed compound can include that glyph.
Stored text, form values, addresses, links and audio keys stay as supplied.

Move a word to the next line first. For large expressions the old 65% floor still split compounds at double
text size. Use the largest size that works, down to the larger of 30% and the secondary text size. Only
a word wider than its line at the floor can break. Refit when text size changes even at the same width.

The five tab names share the largest size that fits their cells, so long labels stay clear of their neighbours even at double text size (R180). The icons and tap areas keep their size.

With the other Listen changes the compressed totals are 128.9 KB at launch, 189.4 KB for all scripts
and 12.51 KB for styles. Keep the same limits across these changes at 129, 190 and 12.6 KB.
R176 checks words from the whole catalog and all four interface dictionaries in both browser engines.
