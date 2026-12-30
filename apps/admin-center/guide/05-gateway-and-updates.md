# 5. Working from anywhere: the Internet Gateway and automatic updates

[Guide home](README.md) · Previous: [Endpoints and agents](04-endpoints-and-agents.md) · Next: [The person at the computer](06-end-user-experience.md)

Two things change once your devices are enrolled: some of them leave the local network, and new versions of OpenDirectory come out. This chapter covers both.

---

## The problem: devices leave the local network

Out of the box, your Management Server is reachable on your **local network** (LAN, short for *local area network*: everything connected to the same router). A laptop or phone somewhere else can't reach it, so it stops checking in. It keeps its last settings, but it won't get new ones, and you can't see it.

**Settings > Internet access for agents** fixes that. It has four ways to reach the server, each with its own page. Turn on as many as you like. Agents try the local network first, then each way that's on, from top to bottom, so every extra way is a backup for the others.

| Way in | Choose it when | What you need |
| --- | --- | --- |
| **Port forwarding** | You control the router and have a public IP address | A forwarding rule on the router |
| **Cloudflare Tunnel** | You can't or don't want to open a port | A domain on Cloudflare (the free plan is enough) |
| **Other tunnel or reverse proxy** | You already use Tailscale Funnel, ngrok, frp, Pangolin, Caddy or nginx | Its public `https://` address |
| **VPN** | Your devices already use Tailscale, WireGuard or ZeroTier | The VPN on the server and on each device |

## The Internet Gateway

The first three lead to the **Internet Gateway**, a second door into your Management Server that's safe to open to the internet. It serves **only Endpoint Agents**. The Admin Center, the sign-in page and everything else stay on the local network.

![Internet access for agents, with the live status of each way to reach the server](images/internet-access.png)

### How it keeps strangers out

Anyone on the internet can knock on an open door, so the gateway checks *both* sides of every connection. This is called **mutual TLS**:

1. **The agent checks the server**, by its pinned fingerprint, exactly as on the local network (chapter 4).
2. **The server checks the agent.** Each enrolled agent automatically gets a **device certificate**: a digital ID card issued by a small built-in certificate authority called the **Device Identity CA**. Apart from enrolling and getting that certificate, the gateway refuses any request without a valid one.

You don't manage these certificates. Agents get theirs at their next check-in, and **retiring** an endpoint revokes it immediately. The Internet access page shows how many endpoints have one.

Services like Cloudflare and ngrok normally decrypt the traffic they carry. Here they can't: the agent makes its own encrypted connection to your server *inside* the tunnel, so the service sees only encrypted data.

### Port forwarding

1. On your router or firewall, **forward TCP port 8444** to the computer running the Management Server. Your router's admin page has a section for it, often called *Port forwarding*, *Virtual server* or *NAT*.
2. In **Settings > Internet access for agents > Port forwarding**, enter the **public address**: the name or public IP address that reaches your router from outside, with the port, such as `https://od.example.com:8444`. (Some internet connections change their IP address now and then; a dynamic DNS service gives you a name that follows it.)
3. Click **Turn on and test**.

Some routers can't connect to their own public address from inside, so the server's own check can fail while the rule is right. As soon as a device checks in this way, the page shows it as working. To try it yourself, open the address from another network, such as a phone on mobile data.

### Cloudflare Tunnel

1. In Cloudflare, open **My Profile > API Tokens**, choose **Create Custom Token** and add two permissions: `Account · Cloudflare Tunnel · Edit` and `Zone · DNS · Edit`. Limit them to your account and domain.
2. On the **Cloudflare Tunnel** page, paste the token, choose a name such as `od-agents`, enter your domain and click **Create tunnel**. OpenDirectory creates the tunnel and one DNS record. It uses the token once and doesn't save it, so you can delete it in Cloudflare afterwards. If the name already has a DNS record for something else, nothing is changed.
3. Install Cloudflare's connector, `cloudflared`, on the computer running the server and run the command the page shows. The command holds the tunnel's secret and is shown only once. The page shows **Connected** as soon as the connector runs.
4. Click **Turn on and test**.

Turning it off here stops agents using it. To remove it completely, also delete the tunnel and its DNS record in Cloudflare, and uninstall `cloudflared`.

### Other tunnel or reverse proxy

Send it to **port 8445** on this server over HTTPS, without checking the server's self-signed certificate. It must allow WebSockets and have a valid public certificate of its own. The page has ready-made settings for Tailscale Funnel, ngrok and Caddy. Then enter the public address and click **Turn on and test**.

### VPN

If the server is connected to Tailscale, its address is filled in. For WireGuard or ZeroTier, enter the server's address in the VPN with port 8443. Each device needs the same VPN connected. Nothing is open to the internet.

A VPN also lets *you* in: **Settings > Connect another Admin Center or the od CLI** and **Replication & Failover** offer the VPN address once it's on.

### What happens next

At their next check-in, agents learn every address that's on. Nobody has to do anything on the devices. Agents older than 0.26.0 skip the two tunnel options until they've updated.

New devices get every address right away. On the **Enrollment** page, **The device connects over** lists the local network and each way that's on, all of them selected. The device uses the first one that answers and keeps the rest as backups, so the same command works in the office and away from it. Clear a box to leave an address out.

### See what's working

The server tests every way that's on, all the time: every 30 seconds, or every 10 while one fails. The Internet access page shows each as **Working** or **Not working**, and each way's own page shows which step failed and what to check. When a way stops working you also get a critical alert on the **Overview** and a **gateway.down** entry in the Audit Log, which your webhooks and other integrations receive, then **gateway.up** when it's back.

On the **Endpoints** page, the **Connection** column shows how each device reaches the server and how many backups it has. The device's own page lists them, with when each was last used.

### When something fails

- **One way stops working:** devices switch to the next one by themselves. Computers go back to the local network within 5 minutes of it being reachable, Android devices within an hour.
- **The server itself goes down:** more ways in don't help, because they all lead to the same server. Add a **replica server** under **Replication & Failover**. Devices switch to it and keep getting their settings.
- **Devices outside the local network** need a way in to the replica too. Open the replica's own Admin Center, go to **Settings > Internet access for agents** and turn one on, with an address of its own. Agents learn it from the primary.
- **The primary isn't coming back:** promote the replica so you can make changes again. It keeps its own addresses.

---

## Keeping OpenDirectory up to date

There are two kinds of updates, and both are automatic.

### The Admin Center updates itself

When the Admin Center opens, it checks for a new release. If there is one, it offers **Update now** or **Remind me later**. Updates are digitally signed, and the app refuses any download whose signature doesn't match, so a tampered file can't be installed. You can turn the check off in **Settings > Updates**. Updating the Admin Center also updates the Management Server built into it.

### Agents update themselves

When your Management Server is newer than an agent, the agent updates itself. Here's what happens:

1. At check-in, the server tells the agent which version it should be on.
2. The agent downloads the matching build **from your own Management Server** (not from the internet), and checks its SHA-256 checksum, a fingerprint of the file, to make sure it arrived intact.
3. It swaps the new version in and restarts.
4. If the new version can't check in, the agent **rolls back** to the old version on its own.

The server fetches each platform's agent build once, when it needs it, then keeps it. If your server can't reach the internet, use **Download now** in Settings while it can, or copy the files over yourself.

Older agents keep working with a newer server in the meantime. A setting that needs a newer agent simply waits on older ones.

### Rollout rings: update a few first

Updating every computer at once is risky if a new version has a problem. Professionals use **rollout rings**: a small group gets the update first, and everyone else gets it once that group looks fine. Under **Settings > Endpoint Agent updates**, choose the **Rollout**:

| Rollout | What happens |
| --- | --- |
| **As fast as possible** | Every agent updates at its next check-in once the server is newer. This is the default. |
| **In stages** | Endpoints in the pilot OUs first, then about 25% of all endpoints, then everyone. |
| **Pilot OUs only** | Only endpoints in the OUs you tick (and their child OUs) update. Everyone else waits until you change this. |
| **Off** | No agent updates itself. You update agents yourself. |

**In stages** moves on by itself. You choose how long to **wait between stages** (4 hours to 1 week), and the next stage only starts once at least one endpoint shows that the new version works. An endpoint counts as failed when it isn't on the new version 30 minutes after it downloaded it. With **Stop if updates fail** on, the rollout pauses when more than 5% of the endpoints so far failed, and the reason is in the Audit Log. The same card shows the progress and which endpoints didn't update, with **Pause**, **Resume** and **Update everyone now**.

A good pattern: create a **Pilot** OU, put your own computer and one or two volunteers' in it, tick it, and choose *In stages*. The Enterprise baseline creates a Pilot OU for you.

---

> **In Active Directory terms**
>
> | OpenDirectory | Microsoft equivalent |
> | --- | --- |
> | Internet access for agents | Always On VPN, DirectAccess, or the Configuration Manager Cloud Management Gateway |
> | Device Identity CA and device certificates | AD CS computer certificates used for client authentication |
> | Agent self-update | Configuration Manager client upgrades |
> | Rollout rings (pilot OUs and stages) | Deployment rings / pilot collections; Windows Update for Business rings |
