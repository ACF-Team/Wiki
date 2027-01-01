---
title: ACF Tutorials
nav_order: 3
---

# ACF Tutorials

{% if site.data.ponders -%}
These are ACF's in-game [Ponder]({{ site.baseurl }}/docs/ponder.html) tutorials, and they stay up to date with the addon by themselves. Press play, then pick a category and a tutorial.

{% include ponder.html addon="acf" %}

What's in there:
{% comment %} From the built ponders, so search finds them by name. See _ponder/README.md {% endcomment %}
{%- assign category = "" -%}
{%- for entry in site.data.ponders -%}
{%- assign ponder = entry[1] -%}
{%- unless ponder.category -%}{%- continue -%}{%- endunless -%}
{%- if ponder.category != category -%}
{%- assign category = ponder.category %}
- **{{ category }}:** {{ ponder.name }}
{%- else -%}
, {{ ponder.name }}
{%- endif -%}
{%- endfor %}
{%- else -%}
ACF's tutorials can't be shown here right now, but you can still watch them in game with [Ponder]({{ site.baseurl }}/docs/ponder.html).
{%- endif %}
