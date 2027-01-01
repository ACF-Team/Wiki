---
title: ACF Tutorials
nav_order: 3
---

# ACF Tutorials

{% if site.data.ponders -%}
These are ACF's in-game [Ponder]({{ site.baseurl }}/docs/ponder.html) tutorials, and they stay up to date with the addon by themselves. Pick a category, then a tutorial.

{% include ponder.html addon="acf" autoplay=true %}

{% include ponder_list.html addon="acf" %}
{%- else -%}
ACF's tutorials can't be shown here right now, but you can still watch them in game with [Ponder]({{ site.baseurl }}/docs/ponder.html).
{%- endif %}
