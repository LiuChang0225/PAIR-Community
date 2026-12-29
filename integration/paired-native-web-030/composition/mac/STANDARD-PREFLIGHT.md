# Dormant Mac native Standard input preflight (PAIR 7d1591d)

This is deliberately not a packager or owner launch. It checks that the already reviewed native Web source carrier and the separately viewed Standard resource preseal are still the exact checked inputs. It never copies a payload, signs an app, creates an approval, resolves a profile, launches an engine or selects a library.

From the chosen PAIRNEW integration branch with Python 3.11 or later:

    python3 integration/paired-native-web-030/composition/mac/preflight-standard.py --status
    python3 integration/paired-native-web-030/composition/mac/preflight-standard.py --require-release
    python3 integration/paired-native-web-030/composition/mac/preflight-standard.py --check-inputs \
      --web-carrier /physical/isolated/mac-web-candidate \
      --standard-preseal /physical/isolated/standard-091-preseal/PAIRNEW

The first command reports the fixed dormant state. The second always exits 78 with no release admission. It intentionally does not accept a reviewer signature, a self-reported CDHash, an argv/env/file grant, an existing .app or a QA token. The third command is a byte check on actual arm64 Mac: the original full carrier (including inventory.json) and independently reviewed 66595ce0 preseal only, both outside any .app and with no mutable settings. Its exit zero means inputs matched; **assemblyReady and releaseAdmission remain false**.

This preserves the exact 600c read-only preseal semantics: preseal directories and approved regular file modes/pins, exact Web inventory, existing inner Standard engine signature checked without running it, full Reader payload via its pinned manifest, Standard migrations/dictionaries and 543 projected Graph leaves, 97 Vue files, 13 Wiki assets plus its workspace manifest. It does not use or recalculate fresh Graph donor metadata from omitted empty placeholder directories. Complete reviewed pin set is in the tracked lock, not in logs.

We have no linked authenticated outside-app release review provider on this branch. The old Copilot and fresh QA mechanisms are not substitutes. A future separately reviewed native release target must carry the actual compiled 0.3 owner bootstrap, seal its full Mac application and authenticate the detached outer CDHash / descriptor SHA / engine SHA / Standard revision before any profile work. Existing library read would still require a separately enrolled real managed child, current generation and scoped retrieve grant. Do not use this preflight's receipt as either authority.
