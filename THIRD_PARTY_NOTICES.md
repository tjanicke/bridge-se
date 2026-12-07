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

Basis: Bridge SE keeps measured character widths, which are facts about the fonts, not the AFM files themselves; the Adobe
notice is kept here because the widths come from those files. The arrays were read from ReportLab's copy of them, which
ReportLab distributes under its BSD-style license:

> Copyright ReportLab Inc. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
> following conditions are met:
>
> - Redistributions of source code must retain the above copyright notice, this list of conditions and the following
>   disclaimer.
> - Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following
>   disclaimer in the documentation and/or other materials provided with the distribution.
> - Neither the name of the company nor the names of its contributors may be used to endorse or promote products derived
>   from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
> INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
> DISCLAIMED. IN NO EVENT SHALL THE OFFICERS OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
> EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF
> USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT,
> STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN
> IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Source: <https://docs.reportlab.com/developerfaqs/>. Each module's PDF writer points to this file.

## AISC Shapes Database v16.0 (Steel 2D Grillage)

`G.SHAPES` in Steel 2D Grillage holds 498 rows (angles, WTs, C and MC channels) of section dimensions and properties
from the AISC Shapes Database v16.0, published free by the American Institute of Steel Construction:
<https://www.aisc.org/publications/steel-construction-manual-resources/16th-ed-steel-construction-manual/aisc-shapes-database-v16.0/>.
The values are used as published and attributed to AISC. They are not part of the AGPL grant for Bridge SE's own code.
AISC's page states no redistribution terms, and no written permission for redistributing this subset is on record. Until
it is, treat the subset as AISC's data used with attribution, not as covered by this repository's license.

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
