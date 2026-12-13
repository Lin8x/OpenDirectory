# 7. Walkthrough: install and create your domain

[Guide home](README.md) · Previous: [The person at the computer](06-end-user-experience.md) · Next: [Walkthrough: your first computer](08-walkthrough-first-endpoint.md)

This walkthrough takes you from nothing to a working directory, in about ten minutes. You'll use the simplest setup: the Admin Center and the Management Server on one computer.

**You'll need:**

- One computer to be your **Management Server**. It should stay on while you want your other computers managed. A desktop or an always-on laptop is fine for a home or small office.
- Windows 10 or 11, macOS, or a 64-bit Linux desktop.
- About ten minutes.

---

## Step 1: Install the Admin Center

1. Go to the [Download section of the README](../../../README.md#download).
2. Click the button for your operating system:
   - **Windows:** the `.exe` installer.
   - **macOS:** the `.dmg`. Open it and drag OpenDirectory to Applications.
   - **Linux:** the `.deb` for Ubuntu, Debian or Mint, the `.rpm` for Fedora, or the AppImage for anything else.
3. Install it the usual way and open **OpenDirectory**.

The installers aren't code-signed yet, so your computer may warn you the first time. On Windows, click **More info** then **Run anyway**. On macOS, right-click the app, choose **Open**, then **Open** again.

## Step 2: Choose "Create a new directory"

The first screen asks how you want to use OpenDirectory. Click **Create a new directory**. This starts the Management Server inside the app, as the first server of a new domain.

The other options:

- **Join an existing domain as a replica** adds this computer as another server of an OpenDirectory domain you already run. A **full replica** copies everything and can take over if the primary fails. A **directory-only replica** copies just users, groups and OUs and runs its own endpoints and GPOs. Chapter 2 compares them.
- **Manage a remote server** turns the app into a console for OpenDirectory servers on other computers, like RSAT. Nothing runs here. Saved servers appear in a list, and **Switch server** in the account menu takes you back to it, which helps if you look after several sites or clients.
- **Synchronize with Active Directory** runs OpenDirectory alongside your existing AD domain, which stays in charge.
- **Migrate from Active Directory** moves you off AD step by step. See "Already have a directory?" below.

### Just want to look around?

**Explore a demo directory**, at the bottom of the start screen, opens a sandbox with a sample company called Harborline Freight. It has users in department OUs, security groups, Windows, macOS, Linux and Android endpoints, GPOs, access policies, a just-in-time role, help desk chats and a month of audit history, so you can try every page without building a lab. The endpoints are simulated. Jobs and the Services, Software, Processes and Containers views answer with sample results. **Remote desktop** opens a sample desktop for the endpoint's OS (Windows, Windows Server, macOS or Linux, or the text console of a Linux server), in background mode too, and the **remote shell** is a simulated console that answers common commands such as `ipconfig`, `Get-Service`, `df -h` or `docker ps`.

The demo keeps its data in its own folder and only listens on this computer, so it never touches a real directory. You're signed in as the sample Domain Admin. To see the delegated operator console, sign out and pick **Jordan Patel** (help desk) or **Sam Rivera** (server admin, who can **Switch role**). The purple **Demo** bar at the top of every page has **Reset demo**, which erases your changes and creates the sample data again, and **Exit demo**, which takes you back to the start screen.

## Step 3: Name your organization

![Setup wizard step 1: organization name Contoso Ltd and domain name corp.contosoltd.local](images/setup-1-organization.png)

1. Type your **Organization name**, such as your company or family name.
2. Check the **Domain name** it suggests. You can keep the suggestion (it ends in `.local`, which is fine for private networks) or type your own, such as `corp.yourcompany.com` if you own `yourcompany.com`. Chapter 2 explains what the domain is.
3. Click **Continue**.

### Already have a directory?

On the start screen, or at the top of this step, you can pick something other than a new directory:

- **Synchronize with Active Directory** keeps your AD domain in place and adds OpenDirectory on top (coexistence).
- **Migrate from Active Directory** imports your AD domain so you can switch to OpenDirectory.
- **Directory-only replica** reads users, groups and OUs from an OpenDirectory primary. Chapter 2 explains when to use it.

For Active Directory, the wizard adds an **Active Directory** step where you:

1. Enter a **domain controller** (for example `ldaps://dc01.corp.contoso.com`), a read-only **service account** and its password. The **base DN** is detected for you.
2. Click **Test connection**. It shows how many users, groups, computers and OUs it found, and fills in the domain name.
   If the test fails, it tells you the likely cause in plain words, such as a domain controller with no LDAPS certificate, a firewall blocking port 636, a DNS name that doesn't resolve, or a locked-out bind account, with the steps to fix it. Click **Details** to see the raw error.

Everything after that is the same. When setup finishes, the first sync runs and your OU tree appears under an OU named for your domain. Chapter 2 has the details.

## Step 4: Create the first Domain Admin

![Setup wizard step 2: full name, username and password for the first Domain Admin](images/setup-2-domain-admin.png)

This is **your** account. You'll use it to sign in to the Admin Center.

1. Enter your **Full name**. The **Username** fills itself in; change it if you like.
2. Choose a strong **Password** (at least 8 characters, longer is better) and type it again to confirm.
3. Write the username and password down somewhere safe, such as a password manager.
4. Click **Continue**.

> If you ever forget this password, the sign-in screen has a **Forgot password?** link. Your computer asks for its own administrator password, and then you can set a new one.

## Step 5: Choose a security baseline

![Setup wizard step 3: the seven security baselines, with Small Business selected](images/setup-3-baseline.png)

A **security baseline** is a ready-made starting point: a set of OUs, groups and GPOs that suit a type of organization. It saves you from building everything from scratch, and you can change all of it afterwards.

| Baseline | Good for | What it sets up |
| --- | --- | --- |
| **Custom (blank)** | Experienced admins with a plan | Only the domain, the two built-in groups and your account |
| **Minimal** | Trying OpenDirectory out, or tracking hardware | A Computers OU and inventory. Nothing is enforced. |
| **Home / Homelab** | Families and tinkerers | Updates, firewall, a simple password policy. You stay an admin everywhere. |
| **Small Business** | Offices of 5 to 250 people | Staff, Workstations, Servers and IT OUs, password rules, screen lock, firewall, encryption checks, automatic updates |
| **Enterprise** | Bigger organizations with an IT team | Department and device OUs, tiered admin groups, patch rings with a pilot group, full auditing |
| **Education** | Schools and universities | Students, Faculty, Staff and Labs OUs, locked-down lab computers |
| **High Security** | Sensitive or regulated work | Long passwords, strict lockout, USB storage blocked, remote access off, full auditing |

Not sure? Click **Not sure? Answer three questions and we'll recommend one.** This guide uses **Small Business**, the most common choice. Click it, then **Continue**.

## Step 6: Customize it (optional)

![Setup wizard step 4: options such as security level, operating system updates, admin model, remote access and compliance packs](images/setup-4-customize.png)

This page lets you adjust the baseline: how strict the security level is, how updates are rolled out, who owns the devices, whether people are local admins, remote access, USB storage, and optional **compliance packs** for regulations such as HIPAA or GDPR.

Anything you leave on **Baseline default** follows the baseline. If you're unsure, leave everything as it is and click **Continue**.

## Step 7: Review and create

![Setup wizard step 5: the list of OUs, groups and GPOs that will be created](images/setup-5-review.png)

The review shows exactly what will be created. Nothing touches any other computer yet, because no computer is enrolled.

1. Leave **Launch at startup** on. It starts the Admin Center (and so your directory) automatically when you sign in to this computer, so it comes back after a restart.
2. Click **Create domain**.

## Step 8: Look around

![The Overview page after setup: one user, three security groups, no endpoints, and a Get started checklist](images/first-overview.png)

You're in. The **Overview** page shows your counts and a **Get started** checklist. With the Small Business baseline you already have:

- four OUs: **Staff**, **Workstations**, **Servers** and **IT**,
- the **Staff** group, plus the built-in **Domain Admins** and **Domain Users**,
- two GPOs: **Default Endpoint Policy** (the security settings) and **Sign-in Accounts** (gives the Staff group accounts on computers).

Before moving on, switch on **Learn mode** at the bottom of the sidebar. Every technical term on screen then gets a short explanation, with its Active Directory name.

![The Learn page showing how the pieces fit together and a table mapping Active Directory tools to OpenDirectory](images/learn.png)

*The **Learn** page, also in the sidebar, has the full list of concepts and a "Coming from Active Directory?" table.*

---

**Next:** [enroll your first computer](08-walkthrough-first-endpoint.md).

<details>
<summary><b>Running the Management Server on a dedicated machine instead</b></summary>

If you'd rather keep the server on a machine that runs with nobody signed in (a small server, a mini PC, a virtual machine), install the Management Server as a service there:

```bash
sudo opendirectory-server install-service
```

Then, from that machine or any other, run the setup wizard in the terminal:

```bash
od init --server https://<server-address>:8443 --fingerprint <sha256>
```

Or use the Docker image ([docs/DOCKER.md](../../../docs/DOCKER.md)), which also serves the Admin Center in a web browser. In the desktop Admin Center, choose **Manage a remote server** and enter the server address and fingerprint shown when the server starts.

</details>
