# Tamper and removal protection

OpenDirectory tells you when an Endpoint Agent is removed, stopped or tampered with, and alerts you when an endpoint stops checking in. It works on every platform: Windows, macOS, Linux (desktop or headless service) and Android.

Every alert and tamper event is an Audit Log entry. Every webhook, Slack and Teams connection in **Integrations** receives it too. To send only these, set the connection's events to `endpoint.`.

| Event | Who | When |
| --- | --- | --- |
| `endpoint.unenroll` | Endpoint Agent | The agent left management (Leave management on Android, `opendirectory-agent unenroll`, `uninstall --purge`). The details say why and who started it. |
| `endpoint.tamper` | Endpoint Agent | The service was stopped, disabled or edited, the agent wasn't running while the device was on, Android Device Admin was turned off, or someone tried to unenroll without a valid code. |
| `endpoint.offline` | Monitoring | No check-in for longer than the offline threshold (24 hours for computers, 4 hours for phones and tablets by default). Raised once. |
| `endpoint.stale` | Monitoring | No check-in for longer than the stale threshold (14 days by default). Raised once. |
| `endpoint.online` | Monitoring | An endpoint that was offline or stale checks in again. |
| `endpoint.unenroll_code` | Admin | An admin generated an unenroll code for an endpoint. |
| `settings.endpoint_protection` | Admin | An admin changed the settings below. |

The monitor checks every minute, on the primary Management Server only. It stores each endpoint's last state, so a restart doesn't raise the same alert twice. After an upgrade, the first check records each endpoint's current state without alerting.

## Settings

In the Admin Center, open **Settings** and scroll to **Endpoint protection** (Domain Admins). Set:

- **Alert when endpoints stop checking in**, with **Computers offline after** (hours, default 24), **Phones and tablets offline after** (hours, default 4) and **Stale after** (days, default 14).
- **Require an unenroll code to remove the agent** (off by default).

Click **Save**. The note next to it changes from "Unsaved changes" to "Saved", and the change is recorded in the Audit Log as `settings.endpoint_protection`.

The same settings through the API, for scripts:

```bash
# Read the settings (any signed-in admin).
curl -sk https://SERVER:8443/api/v1/settings/endpoint-protection -H "authorization: Bearer $TOKEN"

# Change them (Domain Admins). All five fields are needed.
curl -sk -X PUT https://SERVER:8443/api/v1/settings/endpoint-protection \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"alerts_enabled":true,"offline_hours_desktop":24,"offline_hours_mobile":4,"stale_days":14,"require_unenroll_code":false}'
```

The reply is the saved settings. Offline thresholds are 1 to 720 hours, and stale is 1 to 365 days and must be longer than both offline thresholds. Get a token from `POST /api/v1/auth/login`, or with `od login` (the od CLI).

## Unenroll codes

With `require_unenroll_code` on, nobody can remove the agent without a one-time code from IT. That covers Leave management on Android, and `opendirectory-agent unenroll` or `uninstall` on computers. Attempts without a valid code are refused and recorded as `endpoint.tamper`.

To give someone a code (Domain Admins): open the endpoint in the Admin Center and click **Unenroll code** at the top (or **Generate code** in its **Protection** card), then **Generate**. The dialog shows the code once, and for a computer the exact command to run on it.

With the API:

```bash
curl -sk -X POST https://SERVER:8443/api/v1/endpoints/ENDPOINT_ID/unenroll-code -H "authorization: Bearer $TOKEN"
# {"code":"7KQM-2XPA-9DWE","expires_at":"…","required":true}
```

- The code works once, only on that endpoint, for 72 hours. Generating another one replaces it.
- It's shown only in that reply. The server stores only a hash.
- The agent also gets a salted hash at its next check-in, so a device that's offline can still check the code.

On a computer:

```bash
sudo opendirectory-agent unenroll --code 7KQM-2XPA-9DWE --reason "Laptop returned to IT"
```

It prints `Reported to https://…: this endpoint left management.` and removes the service and the agent's state. Local accounts the agent created are left in place. `sudo opendirectory-agent status` shows whether this endpoint needs a code (the `Unenroll:` line).

> With codes required, removing the Linux package (`apt remove`, `dnf remove`) or uninstalling the Windows .msi doesn't stop the agent. The copy in `/usr/local/bin` or `Program Files` keeps running and reports the attempt. Run `unenroll --code` first.

## Computers (Windows, macOS, Linux, headless)

The agent runs as a service that starts at boot and restarts when it stops. In addition:

- **Stops are reported.** On Linux and Windows, stopping the service (`systemctl stop`, Services.msc, `sc stop`) is reported at once as `service_stopped`. A shutdown or restart isn't. macOS doesn't let a daemon tell a shutdown from a stop, so there the stop shows up at the next start.
- **Time not running is reported.** At each start the agent compares a heartbeat it writes every check-in with the boot time. It reports `agent_not_running` when:
  - the service was stopped for more than 10 minutes,
  - the agent ended without stopping cleanly and was gone for more than 30 minutes (killed or crashed; it may also mean the computer slept),
  - or it started more than 15 minutes after the computer booted (the service was off or disabled).
- **The service definition is restored.** Every 5 minutes the agent checks its systemd unit (`/etc/systemd/system/opendirectory-agent.service`) or launchd plist (`/Library/LaunchDaemons/dev.opendirectory.agent.plist`). If one was deleted or edited, the agent writes it back and reports `service_modified`. The agent remembers a hash of the definition it wrote, so its own updates aren't reported.
- **A disabled service is turned back on.** This covers `systemctl disable`, `launchctl disable` and a Windows startup type of Disabled or Manual. The agent sets it back and reports `service_disabled`.
- **Restart never gives up.** The systemd unit has `StartLimitIntervalSec=0`. On Windows, failure actions also apply when the agent exits with an error (`sc failureflag 1`).
- **Events reach the server even when it's offline.** Each event is sent at once, or queued in the agent's data folder and sent with the next check-in.

What you'll see: a **Tamper** chip next to the endpoint in **Endpoints** and on its page (for 7 days), its **Protection** card showing when, a **Tamper event** warning on the Overview, and the Audit Log entry. **Endpoints** has a **Tamper** filter, and the **Status** filter has **Left management**.

An administrator on the computer can still stop the agent for good: delete its files, block its network, or reinstall the OS. You'll then see the endpoint go **offline**, then **stale**, with no unenroll event. That silence is the alert.

## Android

### Every phone

- **Leave management** reports `endpoint.unenroll` before it forgets the enrollment. With codes required, the app asks for the **Unenroll code**. A wrong or expired code is refused, and the attempt is recorded. When the phone is offline, the app checks the code against the hash from its last check-in.
- Uninstalling the app or clearing its data sends nothing; Android doesn't let an app know. The phone goes **offline** after the mobile threshold (4 hours by default).

### Device Admin (uninstall protection)

While the agent's Device Admin is active, Android won't uninstall the app. Turning it off first shows the agent's warning. Both the request and the deactivation are reported as `endpoint.tamper` (`device_admin_disable_requested`, then `device_admin_disabled`). The agent uses no Device Admin policies: it can't lock, wipe or see anything more.

To turn it on, the person with the phone opens the OpenDirectory Agent and taps **Turn on uninstall protection** on the Status screen, then **Activate this device admin app** on Android's screen. The Status screen then shows **Uninstall protection: on**, and the Admin Center shows it in the endpoint's **Protection** card at once. Check it on the phone in **Settings › Security & privacy › More security & privacy › Device admin apps**: **OpenDirectory Agent** is switched on.

IT can also turn it on from a computer with adb (USB debugging on):

```bash
adb shell dpm set-active-admin dev.opendirectory.agent/.AdminReceiver
```

It prints `Success: Active admin set to component dev.opendirectory.agent/.AdminReceiver`.

### Device Owner (company-owned phones)

On a fully managed phone the agent is the Device Owner. Then:

- the app can't be uninstalled,
- factory reset from Settings is blocked,
- and leaving management with a valid code lifts both and removes Device Owner.

Android only allows a Device Owner to be set on a phone with no accounts added. Use a new or freshly reset phone:

1. Reset the phone, or take it out of the box. In setup, skip adding a Google account.
2. Turn on Developer options and **USB debugging**, and connect it by USB.
3. Install the agent and make it Device Owner:

   ```bash
   adb install OpenDirectory-Agent-android.apk
   adb shell dpm set-device-owner dev.opendirectory.agent/.AdminReceiver
   ```

   It prints `Success: Device owner set to package dev.opendirectory.agent/.AdminReceiver`. If it says there are already accounts on the device, remove them in **Settings › Passwords & accounts**, or reset the phone and try again.
4. Open the agent and enroll it as usual.
5. Check it:

   ```bash
   adb shell pm uninstall dev.opendirectory.agent    # Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]
   adb shell dumpsys user | grep -o no_factory_reset  # no_factory_reset
   ```

   In the Admin Center, the endpoint's **Protection** card says **Company phone (Device Owner)**. On the phone, the Status screen says **Uninstall protection: on (company phone)**.

Now you can add Google accounts. Factory reset protection (FRP) stays Android's own: after a reset, the phone still asks for the last Google account that was on it.

## Not built yet

- **Device Owner by QR code**: needs Android's provisioning screens in the app. Use adb for now.
- **Remote lock, wipe and lost mode** for Device Owner phones: these need new job types and Admin Center actions.
- **Blocking the service stop itself** on computers (refusing Stop in Windows, `RefuseManualStop=` in systemd). Package upgrades and the .msi uninstaller stop the service, so this needs packaging changes first. Stops are reported instead.
