# Third-party notices

Bridge SE's own code is under the GNU Affero General Public License v3.0 (see `LICENSE`). These parts come from others
and keep their own terms.

## Standard 14 PDF font metrics (Adobe, via ReportLab)

The PDF writers in seven modules (`PDF_METRICS` in Steel Line Girder, Steel 2D Grillage, CSiBridge Companion, Concrete
Line Girder, Concrete Slab Bridge, Concrete Box Culvert and Just Lap Splices) carry character widths for Helvetica,
Helvetica-Bold, Helvetica-Oblique, Courier and Symbol. They are taken from Adobe's Core 14 AFM font metric files as
distributed with the ReportLab PDF toolkit (`reportlab.pdfbase._fontdata`). Only the widths, and a Unicode-to-code map for
Symbol, are kept; no values were changed. The PDFs name the standard fonts and embed no font programs.

Adobe's notice for the Core 14 AFM files:

> Copyright (c) 1985, 1987, 1989, 1990, 1991, 1992, 1993, 1997 Adobe Systems Incorporated. All Rights Reserved.
>
> This file and the 14 PostScript(R) AFM files it accompanies may be used, copied, and distributed for any purpose and
> without charge, with or without modification, provided that all copyright notices are retained; that the AFM files are
> not distributed without this file; that all modifications to this file or any of the AFM files are prominently noted in
> the modified file(s); and that this paragraph is not modified. Adobe Systems has no responsibility or obligation to
> support the use of the AFM files.

Modification note, as that notice asks: Bridge SE keeps only the character widths (and the Symbol code map) from the AFM
files, reformatted as JavaScript arrays; all other AFM content is omitted.

ReportLab is distributed under a BSD-style license, copyright ReportLab Inc.:
<https://www.reportlab.com/opensource/> and <https://docs.reportlab.com/developerfaqs/>.

## AISC Shapes Database v16.0 (Steel 2D Grillage)

`G.SHAPES` in Steel 2D Grillage holds 498 rows (angles, WTs, C and MC channels) of section dimensions and properties
from the AISC Shapes Database v16.0, published free by the American Institute of Steel Construction:
<https://www.aisc.org/publications/steel-construction-manual-resources/16th-ed-steel-construction-manual/aisc-shapes-database-v16.0/>.
The values are used as published and attributed to AISC. They are not part of the AGPL grant for Bridge SE's own code.
AISC's page states no redistribution terms; the terms for redistributing this subset have not been recorded.

## Fonts

Pages load Chakra Petch, IBM Plex Sans and IBM Plex Mono from Google Fonts. All three are under the SIL Open Font License
1.1. No font files are stored in this repository.

## Analytics

Pages load the Umami tracker (Umami v3, MIT license, <https://github.com/umami-software/umami>) from the Open DOT analytics
server at collect.open-dot.org. It is served separately and is not part of this repository.

## Specifications

The modules cite AASHTO, ASTM, IDOT and Iowa DOT publications by article and table number and implement their methods in
independently written code. No specification text or table is reproduced; licensed reference documents are never stored
in this repository.
