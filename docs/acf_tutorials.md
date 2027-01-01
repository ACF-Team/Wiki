---
title: ACF Tutorials
nav_order: 3
---

# ACF Tutorials

These are ACF's in-game [Ponder]({{ site.baseurl }}/docs/ponder.html) tutorials, and they stay up to date with the addon by themselves. Press play to start one.

{% comment %} The list comes from the built ponders, see _ponder/README.md {% endcomment %}
{%- assign category = "" -%}
{%- for entry in site.data.ponders -%}
{%- assign board = entry[0] -%}
{%- assign ponder = entry[1] -%}
{%- unless ponder.category -%}{%- continue -%}{%- endunless -%}
{%- if ponder.category != category -%}
{%- assign category = ponder.category %}

## {{ category }}

{{ ponder.about }}
{%- endif %}

### {{ ponder.name }}

{{ ponder.description }}

{% include ponder.html board=board %}
{%- endfor -%}
{%- if category == "" %}

They can't be shown here right now, but you can still watch them in game.
{%- endif %}
