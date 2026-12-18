# 0254 Allow for rounding when measuring a word

Accepted on 18 December 2026. Extends [0224](0224-fit-long-words.md) and
[0227](0227-preserve-reading-position.md).

A word 196.02 px wide can break on a 196 px line. Both scroll width and
client width report 196. Safari split a Spanish word and a French compound
at double text. Chrome also splits them at nearby widths.

Reserve one CSS pixel at the end of the line while measuring. The usual
border box keeps its outer width. Remove the reserve before paint. This
works in both apps without another layout pass or changes to saved text.
A word that just fits may get slightly tighter spacing or the next smaller
size. Test the actual line breaks at whole and fractional widths.
