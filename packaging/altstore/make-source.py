#!/usr/bin/env python3
"""Write the AltStore / SideStore source for a release.

    packaging/altstore/make-source.py <version> <ipa> <out.json>

AltStore and SideStore read this file to offer OpenDirectory and its
updates. Its stable URL is
https://github.com/Lin8x/OpenDirectory/releases/latest/download/altstore-source.json
and a copy is kept in packaging/altstore/source.json.
"""
import datetime
import json
import os
import sys

version, ipa, out = sys.argv[1].lstrip("v"), sys.argv[2], sys.argv[3]
repo = "https://github.com/Lin8x/OpenDirectory"
raw = "https://raw.githubusercontent.com/Lin8x/OpenDirectory/main"
source = {
    "name": "OpenDirectory",
    "identifier": "io.github.lin8x.OpenDirectory.source",
    "subtitle": "Directory, Group Policy and endpoint management for every OS",
    "description": "The official source for the OpenDirectory iOS and iPadOS app.",
    "sourceURL": f"{repo}/releases/latest/download/altstore-source.json",
    "iconURL": f"{raw}/apps/ios/OpenDirectory/Assets.xcassets/AppIcon.appiconset/icon-1024.png",
    "website": repo,
    "tintColor": "#0A84FF",
    "apps": [
        {
            "name": "OpenDirectory",
            "bundleIdentifier": "io.github.lin8x.OpenDirectory",
            "developerName": "Lin8x",
            "subtitle": "A read-only Admin Center for your directory",
            "localizedDescription": "See your OpenDirectory directory on iPhone and iPad: endpoints online and compliance, users, devices and the audit log. Read-only: make changes in the Admin Center or the web console.",
            "iconURL": f"{raw}/apps/ios/OpenDirectory/Assets.xcassets/AppIcon.appiconset/icon-1024.png",
            "tintColor": "#0A84FF",
            "category": "utilities",
            "screenshots": [],
            "versions": [
                {
                    "version": version,
                    "date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "localizedDescription": f"See the release notes: {repo}/releases/tag/v{version}",
                    "downloadURL": f"{repo}/releases/download/v{version}/OpenDirectory-iOS.ipa",
                    "size": os.path.getsize(ipa),
                    "minOSVersion": "16.0",
                }
            ],
            "appPermissions": {"entitlements": [], "privacy": {}},
        }
    ],
    "news": [],
}
with open(out, "w") as f:
    json.dump(source, f, indent=2)
    f.write("\n")
