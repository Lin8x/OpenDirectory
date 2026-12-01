# 2. The directory: domains, OUs, users and groups

[Guide home](README.md) · Previous: [The big picture](01-big-picture.md) · Next: [Group Policy](03-group-policy.md)

A **directory** is a database that describes your organization: who works there, which teams they're in and which computers you own. It's called a directory for the same reason a phone book is: you look things up in it. Everything else in OpenDirectory (policies, sign-in, scripts) reads from the directory, so this is the place to start.

The directory has four building blocks: the **domain**, **organizational units**, **users** and **security groups**.

---

## The domain: the boundary of everything

A **domain** is the name of your whole directory. Everything you manage belongs to exactly one domain. It's written like a web address, for example `corp.contoso.com` or `corp.myhome.local`.

Why a web-address style name? Because later, computers may need to find your server by that name on the network, the same way your browser finds a website. If you own a real domain like `contoso.com`, use a sub-name such as `corp.contoso.com`. If you don't, use one ending in `.local`, which is reserved for private networks. The setup wizard suggests one for you.

People in your directory can write their username in two ways, both meaning the same thing:

- `CORP\alex.morgan` (the short domain name, a backslash, then the username)
- `alex.morgan@corp.contoso.com`

You choose the domain name once, in the setup wizard. Pick something you're happy to keep.

---

## Organizational units (OUs): folders for your stuff

An **organizational unit** (OU, said "oh-you") is a folder inside the domain. You put users, groups and computers into OUs to keep things tidy, exactly like folders on your desktop.

OUs can hold other OUs, so you get a tree:

```
corp.contoso.com            ← the domain (the top of the tree)
├── Staff                   ← people
├── Workstations            ← desktops and laptops
│   ├── Laptops
│   └── Desktops
├── Servers
└── IT
```

![The Organizational Units page with the tree on the left and the Workstations OU open on the right](images/ous.png)

*The **Organizational Units** page. The tree is on the left; the right shows what's inside the selected OU and which policies are linked to it.*

### Why OUs matter more than ordinary folders

OUs aren't only for tidiness. They are **where you attach policies**. When you link a policy to the Workstations OU, every computer in Workstations gets it, and so does every computer in Laptops and Desktops below it. This is called **inheritance**: child OUs inherit from their parents, like children inheriting eye color.

So the best way to design your OUs is to ask: *"Which computers should get the same settings?"* Common choices are by device type (Workstations, Servers, Labs), by location (London, New York), or by department. You can always move things later.

**A computer is in exactly one OU.** You pick it when the computer enrolls (chapter 4), and you can move it any time from its page.

---

## Users: one account per person

A **user** (or user account) is one person's identity: their **username**, **password**, full name, email, job title and department. When you create a user, they can sign in to the computers you allow (chapter 3 explains how you allow it).

![The Users page listing twelve people with their department, OU and status](images/users.png)

*The **Users** page.*

A few rules worth knowing:

- **Usernames are 1 to 20 characters**, made of letters, numbers, dots, dashes and underscores, starting with a letter. The limit of 20 exists because Windows can't sign in longer names. `alex.morgan` is a good style.
- **Passwords follow your password policy.** The **Default Domain Password Policy** (under **Password Policies**) sets the minimum length, how often passwords expire and how many wrong attempts lock an account. You can give some groups stricter rules with a *fine-grained password policy*.
- **Disabling is better than deleting.** When someone leaves, disable the account: they can't sign in anywhere, but their account and history are kept. If you do delete someone, they sit in the **Recycle Bin** for 180 days.
- **People can reset their own password** with **Change password** on a sign-in screen, or you can give them a one-time reset code.

### Domain Admins: the people who run OpenDirectory

A **Domain Admin** is a user with full control: they can sign in to the Admin Center, change any setting and run commands on any computer. The account you create in the setup wizard is the first Domain Admin. To make someone else one, switch on **Domain Admin** when you create or edit them.

Keep this list short. Anyone who is a Domain Admin can control every enrolled computer.

---

## Security groups: teams you can point at

A **security group** is a named list of users, like "Sales" or "Laptop Users". Instead of giving permissions to people one at a time, you give them to a group, then add and remove people from the group.

This is the most important habit in directory management. Say Finance needs access to the finance laptops:

- **Without groups:** you add Avery, Harper and Sam to the laptop policy one by one. When Sam leaves and Jo joins, you edit the policy.
- **With groups:** the laptop policy says "members of the **Finance** group". When Sam leaves and Jo joins, you change the group. The policy never changes.

![The Security Groups page showing Domain Admins, Domain Users, Engineering, Finance, Marketing, Sales and Staff](images/groups.png)

*The **Security Groups** page.*

Two groups are built in and always exist:

| Group | Who's in it | Used for |
| --- | --- | --- |
| **Domain Admins** | People who run OpenDirectory | Signing in to the Admin Center and the `od` command |
| **Domain Users** | Every user, automatically | Targeting "everyone" |

A user can be in as many groups as you like.

### Groups versus OUs: what's the difference?

This confuses everyone at first, so here's the short rule:

- An **OU** is *where something lives*. Each user or computer is in exactly one OU. You link **policies** to OUs to decide which **computers** get which settings.
- A **group** is *a list of who belongs*. A user can be in many groups. You use groups inside policies to decide which **people** get something, such as an account on a computer.

A practical example: the Finance laptops live in the **Workstations** OU, so they get the workstation security settings. The people allowed to sign in to them are the **Finance** group.

## Access policies: who can do what

Domain Admins can do everything. Anyone else who signs in to the Admin Center gets only what **access policies** allow. These work like AWS IAM policies. Find them under **Directory > Access Policies**.

A policy is a short JSON document made of **statements**. Each statement says:

- **Effect**: `Allow` or `Deny`.
- **Action**: what can be done, such as `endpoint:RemoteDesktop` or `user:ResetPassword`. `endpoint:*` means every endpoint action.
- **Resource**: what it applies to, as a resource name: `odrn:ou/<id>/*` for an OU and its child OUs, `odrn:group/<id>` for a group's members, `odrn:endpoint/<id>`, `odrn:user/<id>`, `odrn:tag/env=prod` for tagged objects, or `*` for everything.
- **Condition** (optional): when it applies, for example only with two-factor sign-in (`od:MultiFactorAuthPresent`), only from the office network (`od:SourceIp`), only until a date (`od:CurrentTime`), or only on Windows (`od:ResourceOs`).

```json
{
  "Version": "2026-11-28",
  "Statement": [
    { "Effect": "Allow", "Action": ["endpoint:View", "endpoint:RemoteDesktop"], "Resource": "odrn:ou/<Sales OU id>/*" },
    { "Effect": "Deny", "Action": "endpoint:RemoteShell", "Resource": "odrn:tag/env=prod" }
  ]
}
```

Three rules decide every request:

1. Everything is **denied by default**.
2. A matching **Allow** grants access.
3. A matching **Deny** always wins, even over an Allow in another policy.

You don't have to type JSON. The **visual editor** has checkboxes for actions, pickers for OUs, groups, endpoints and tags, and ready-made conditions. The **JSON** tab shows the same policy as text, and both tabs check the policy as you type.

**Attach** a policy to a user, a security group (including groups synced from Active Directory) or a role. When you attach one, you can **limit it** to an OU, group, endpoint or tag. That way one built-in policy such as **HelpdeskAccess** can serve every office. OpenDirectory includes managed policies for common jobs: ReadOnlyAccess, HelpdeskAccess, EndpointOperatorAccess, RemoteDesktopUsers, LapsPasswordReaders, a RequireMfaForRemoteAccess guardrail and more.

**Roles** are permissions that people switch to for a limited time ("just-in-time" admin). Say who may use a role, how long a session lasts, and whether it needs two-factor sign-in. An operator picks **Switch role** in their console, and only the role's policies apply until they switch back or time runs out.

Before you change anything, use the **Policy Simulator** to see what someone can do, and why: it names the statement that allowed or denied each action. **Access Analyzer** flags risky or broken policies, such as full access with no limit or a policy that points at a deleted OU. It also answers "who can get into this computer?". Every change to policies, attachments, roles and tags is in the Audit Log.

The **Delegation of Control** wizard still works. Each delegation is saved as a policy attached to its user or group, and delegations made before policies existed were converted automatically.

## Using an existing Active Directory domain

If you already run Active Directory, you don't have to recreate it. There are two ways to bring it in:

- **Synchronize with Active Directory (coexistence).** AD stays exactly as it is and stays authoritative. OpenDirectory follows it and adds what AD doesn't do well: managing macOS, Linux and Windows Home, GPOs for every OS, scripts, patching and remote tools. Good for organizations that can't or don't want to replace an older setup, and as a fallback while you evaluate OpenDirectory.
- **Migrate from Active Directory.** For moving off AD. Everything is imported and kept in sync while you migrate, and when you're ready, a cutover makes OpenDirectory authoritative.

 Connect it at setup, or later under **Integrations > Active Directory domain**. OpenDirectory reads the domain over LDAPS with a read-only service account and never writes to it.

**What you need.** Type your domain name (such as `corp.contoso.com`) and click **Find**: OpenDirectory looks up a domain controller and fills in its address and the base DN. You also need a service account, which is an ordinary domain user with no admin rights. Create one in Active Directory Users and Computers, or in PowerShell on a domain controller:

```powershell
New-ADUser svc-opendirectory -AccountPassword (Read-Host -AsSecureString) -Enabled $true -PasswordNeverExpires $true
```

Then enter it as `svc-opendirectory@corp.contoso.com`. **Where do I find this?** on the form lists the PowerShell for every other value, such as `(Get-ADDomainController -Discover).HostName` for a domain controller's name and `(Get-ADDomain).DistinguishedName` for the base DN.

What comes across:

- **The OU tree**, under an OU named for your domain (for example `corp.contoso.com / Contoso / Sales`).
- **Users**, with their OU, name, email, title, department and whether they're enabled. Users deleted in AD are disabled here.
- **Security groups** and who's in them. Members of your AD **Domain Admins** group (or another group you choose) become Domain Admins here.
- **Computer accounts.** A computer that already has an agent is moved to its AD OU and groups. One that doesn't is listed under **Endpoints > Computer accounts not enrolled yet**, and joins its OU and groups as soon as an agent with the same name enrolls.

**Passwords** can't be read out of Active Directory, so OpenDirectory asks the domain controller instead. When a synced user signs in, their password is checked against AD. If it's right, it's also saved here, so managed computers can create their sign-in account with it. If no domain controller can be reached, the saved password still works. People change their password in AD as usual (Ctrl+Alt+Delete on a domain computer).

Synced users, groups and OUs can be edited here, but Active Directory's values win at each sync (every 15 minutes by default), so make lasting changes in AD. Endpoints, GPOs, scripts, remote tools and delegation work as usual.

### Migrating: capture passwords, then cut over

Active Directory doesn't hand out password hashes over LDAP, so a migration captures each person's password the first time they sign in to OpenDirectory (the Admin Center, the web console, or a self-service password change). **Integrations** shows the progress: how many users' passwords are captured, who hasn't signed in yet, and how many computer accounts have an agent enrolled.

When you're ready, click **Complete migration** and **Cut over**. One last sync runs, then the synced users, groups, OUs and computers become ordinary OpenDirectory objects, sign-ins stop going to the domain controllers, and the connection is removed. Anyone who never signed in needs a password reset afterwards; you can disable those accounts at cutover instead. Active Directory itself isn't touched, so decommission it on your own schedule.

You can create local users, groups and OUs alongside the synced ones, link GPOs to synced OUs, and use synced groups in GPOs. To give someone limited rights, delegate to an AD group on the **Delegation of Control** page, or attach an access policy to the AD group: its members sign in with their domain password and see only what you allowed. Policies live on this server and are never written back to Active Directory, and members of the AD admin group are Domain Admins here.

The **Browse** button on the connection reads the domain live from the domain controller, like Active Directory Users and Computers, without storing anything.

## Replicas: more than one server

To add a second server to an OpenDirectory domain, choose **Join an existing domain as a replica** on the start screen. There are two kinds:

| | Full replica | Directory-only replica |
| --- | --- | --- |
| What it copies | Everything: directory, GPOs, endpoints, settings | Users, groups and OUs |
| How | The primary's database, every minute | Over LDAP, every 5 minutes |
| Endpoints, GPOs, scripts, remote tools | Shared with the primary | Its own |
| Can take over if the primary fails | Yes (promote it on Replication & Failover) | No |
| Good for | Failover and resilience | A branch office or a separate team that shares the main directory |

For a full replica you need a join code from the primary's **Replication & Failover** page. For a directory-only replica, turn on the **LDAP server** in the primary's **Network Services** and create a user for the connection. Directory objects from the primary are read-only on a directory-only replica; sign-ins are checked against the primary and still work from a remembered password if it can't be reached.

---

> **In Active Directory terms**
>
> Everything in this chapter uses the same names and works the same way as in Active Directory:
>
> | OpenDirectory | Active Directory |
> | --- | --- |
> | Domain | AD domain (forests and trees aren't used; there's one domain) |
> | Organizational unit | OU |
> | User | User object |
> | Security group | Security group (global scope) |
> | Domain Admins / Domain Users | The built-in groups of the same name |
> | Default Domain Password Policy | Default Domain Policy's password and lockout settings |
> | Fine-grained password policy | Password Settings Object (PSO) |
> | Recycle Bin | AD Recycle Bin |
>
> The main difference is where users sign in. In AD, a computer must *join the domain* before directory users can sign in to it. OpenDirectory instead creates a matching local account on each computer, which works even on editions like Windows Home that can't join a domain. Chapter 4 explains this.
