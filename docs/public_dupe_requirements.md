---
title: Public Dupe Requirements
nav_order: 5
---

# PUBLIC DUPE BROWSER SUBMISSION REQUIREMENTS

{: .notice}
We expect all submissions for the public dupe browser to follow these.

---

## Autotester

Hold `C + RIGHT CLICK` on an acf baseplate, then click the "Autotester" button.

{% include image.html src="public_dupe_requirements/cmenu.png" width="50%" %}

This opens up the menu below:

{% include image.html src="public_dupe_requirements/autotester.png" width="50%" %}

Click the "Run" or "Run Category" options to run the tests.

Some options have a "Fix" button available, which will attempt to fix the issue. Run at your own risk.

---

## Dupe pack submission tool

{: .notice}
> Nothing leaves your browser until you submit the zip yourself. Save your progress elsewhere.
>
> Fill in the information as instructed. To submit either:
> - Click "Submit on GitHub", then drag the downloaded zip into the issue that opens. This makes the PR for you, and needs a GitHub account.
> - Submit in the `community-resources` channel with this zip.
>
> Updating a pack you already submitted? Load it below, then change only what's different.

<!-- Cropper CSS and local submitter CSS -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/cropperjs@1.5.13/dist/cropper.min.css">
<link rel="stylesheet" href="{{ '/assets/css/dupe_submitter.css' | relative_url }}">

<div id="dupe-submitter">
  <h2>Update a published pack</h2>
  <div class="upload-row">
    <select id="load-pack" aria-label="Published pack"><option>Loading packs...</option></select>
    <button id="load-pack-button" disabled>Load Pack</button>
  </div>

  <h2>Pack Information</h2>
  <label>Pack name: <input id="pack-name" type="text" maxlength="15"></label>
  <label>Author: <input id="author" type="text"></label>
  <label>Contact (Discord): <input id="contact" type="text"></label>

  <h2>Dupes</h2>
  <div id="dupe-list"></div>
  <button id="add-dupe">Add Dupe</button>

  <div style="margin-top:1em;">
    <button id="generate">Download ZIP</button>
    <button id="submit-github">Submit on GitHub</button>
  </div>

  <p id="status" style="margin-top:.5em;color:green;"></p>
</div>

<!-- Scripts: Cropper, JSZip, then local submitter script -->
<script src="https://cdn.jsdelivr.net/npm/cropperjs@1.5.13/dist/cropper.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"></script>
<script src="{{ '/assets/js/dupe_submitter.js' | relative_url }}?v={{ site.time | date: '%s' }}"></script>