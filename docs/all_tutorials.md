---
title: All Tutorials
nav_order: 4
---

# All Tutorials

{% if site.data.ponders -%}
These are the in-game [Ponder]({{ site.baseurl }}/docs/ponder.html) tutorials of ACF and our other addons, and they stay up to date by themselves. Pick an addon, then a tutorial.

{% include ponder.html autoplay=true %}

{% include ponder_list.html %}
{%- else -%}
The tutorials can't be shown here right now, but you can still watch them in game with [Ponder]({{ site.baseurl }}/docs/ponder.html).
{%- endif %}
