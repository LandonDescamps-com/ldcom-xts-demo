# Beckhoff XTS Demo

A four-mover Beckhoff XTS showcase: TwinCAT 3 PLC and NC with the new XTS Controller, and a TwinCAT HMI with a live 3D view of the track. It includes a step-by-step commissioning tutorial that takes a new user from an empty IPC to running movers.

> **Status:** a showcase and learning example, not a product. It has no safety functions: the movers are stopped by the PLC program only. Check the speeds, forces and your guarding before you run it on your own track.

> **Start here:** open [`Beckhoff XTS HMI Demo/Tutorial/index.html`](Beckhoff%20XTS%20HMI%20Demo/Tutorial/index.html) in a browser. You can also use the **Tutorial** button on the HMI once it runs on your IPC. It works offline, with no internet needed.

## What it does

| | |
|---|---|
| **Modes** | **Random:** pairs 1+2 and 3+4 drive to random places at random speeds.<br>**Speed followers:** all four movers equally spaced and geared to Mover 1.<br>**Force followers:** the rear mover of each pair takes the force of the front mover (XTS force coupling).<br>**Free jog:** the ring spaced as in Speed followers; a dial on the 3D view sets Mover 1's place on the track (0° = position 0), forward or back. |
| **Tooling** | Paddle, Ball Holder or Egg Web, the same on all four movers. Each tooling sets the speed and acceleration limits, the allowed modes, the clamp offset and the minimum spacing.<br>**Ball Holder:** two cups on a crossbar that turns on a mast over the mover; a guide disc on the rail turns the cups toward their partner in the curves.<br>**Egg Web:** the egg floats in a web of four lines to the movers (Speed followers and Free jog only). |
| **Objects** | One object per pair (pair 1+2 and pair 3+4 can hold different things): None, Dummy egg, Egg, Tennis ball, Soft ball, Squish ball and two spare slots. Each object has a size, a clamping force, a speed limit and a 3D model.<br>**Train:** an object between Movers 2 and 3 as well makes the four movers one train behind Mover 1 (Random and Force followers). A train needs one XTS parameter set per mover, so that each closing mover has its own force limit. |
| **Load, Clamp, Go** | The GO button shows what its next press does.<br>**Load:** every mover drives to its start point on a straight, from wherever it stands, and the pairs open (clamp spacing + 25 mm).<br>**Clamp:** the pairs close to *clamp offset + object size* (Ball Holder: less what the ball sinks into the two cups, and 8 % of its size as a light squeeze), one after the other, the lower clamping force first, each under its own force limit; a pair that meets its object earlier stops there.<br>**Go:** the force limit is released and the mode starts.<br>**Reset:** clears a fault. |
| **Curve cams** | The clamping points of the tooling sit outside the line the movers are driven on, so with a fixed mover spacing they move apart in the curves. A cam per pair (`FB_XtsCurveCam`) closes the follower up there and keeps the clamped gap; for the Ball Holder it follows the cups as their guide discs turn them. It runs in its own 2 ms PLC task and feeds the follower through NC external setpoint generation; the track geometry is in `GVL_XtsTrack`. |
| **Protection** | Moves go forward only (except Free jog, where the ring moves as one) and keep a minimum gap. Each pair watches its position lag and stops both movers together, hard, when one falls behind. |
| **Start-up** | Mover 1 ID detection runs automatically. The movers are enabled only after it is done. |
| **HMI** | Main page with the 3D track (with on-screen rotate / move / zoom buttons and an iso reset view), tooling and object selection, mode buttons, virtual GO / STOP and mover cards. Settings that do not fit together (object too small, mode not allowed) get a red halo. A TwinCAT state indicator in the header shows Run / Config / Stop like the XAE tray icon and turns red without a connection. Configuration page for tooling, objects, the speeds of the modes and of the Load / Clamp moves, and branding. Tutorial page. Fits a maximised Chrome window at 1920 x 1080, stretches on a full-screen panel and scrolls on smaller screens. |

## Repository layout

```
Beckhoff XTS Demo.sln            TwinCAT XAE solution (open this)
Beckhoff XTS IPC Demo/           TwinCAT project: I/O, XTS TcCOM objects, NC axes, tasks
  XtsDemo/                       PLC project (XTS demo code only)
    POUs/XTS/PRG_XtsDemo         The modes and the Load / Clamp / Go sequence
    POUs/XTS/FB_XtsMoverPair     Two movers as a pair: gearing, spacing, force follow, lag watch
    POUs/XTS/FB_XtsRing          All four movers as a ring (Speed followers, Free jog)
    POUs/XTS/FB_XtsCurveCam      Curve cam of a pair; PRG_XtsCurve calls them in the 2 ms task
    POUs/XTS/FB_XtsForceLimit    Force limit of the XTS parameter set
    GVLs/GVL_XtsTrack            Rail line of the track, for the curve cams
Beckhoff XTS HMI Demo/           TwinCAT HMI project
  Xts.view, XtsConfig.view, XtsTutorial.view
  XtsTrack3D/                    3D view (three.js, track and mover models)
  Tutorial/                      Commissioning tutorial (offline HTML + screenshots)
  Scripts/                       Branding, TwinCAT state, mismatch halos, GO button, drop-down names
  Themes/Theme1/XtsStyle.css     Page size, scrolling, brand colours
packages/                        NuGet packages for the HMI (restored by NuGet, not in git)
```

## Quick start

1. Install **TwinCAT 3.1.4026** with TwinCAT Package Manager on the engineering PC and the IPC (same build on both). Add these workloads:
   - **TF5850** XTS Extension
   - **TE2000** HMI Engineering (engineering PC)
   - **TF2000** HMI Server (IPC)
2. Open `Beckhoff XTS Demo.sln` and restore the HMI NuGet packages: right-click the HMI project and choose **Manage NuGet Packages**.
3. **Choose Target System**: add a route to your IPC.
4. The included I/O and XTS configuration come from the reference bench: 6 modules in a 1500 mm oval and 4 movers. If your hardware differs, scan the EtherCAT bus and run the XTS Configurator inside this project (tutorial steps 3 to 6). Keep the PLC project.
5. Link `GVL_Motion.aMover[1..4]` to Mover Axis 1..4. After building your own XTS configuration, compare the TcCOM object ids in `GVL_Xts` (`MOVER_CONTROLLER_OID`, `PARAMETER_SET_OID`) with the Object Id of your Mover Controllers and XTS Parameter Sets, and correct them: force follow and the clamping force limit are written to these objects. Optional Go / Stop buttons: link the `GVL_IO` signals and set `GVL_IO.bButtonsFitted := TRUE`.
6. **Build Solution**, **Activate Configuration**, Run mode, then **Login** and **Start** the PLC.
   - The PLC has two tasks: `PlcTask` (10 ms) and `PlcTaskCurve` (2 ms) for the curve cams. `PlcTaskCurve` must have the same cycle time as the **NC-Task SAF**, run on the same core and have a higher priority (a lower number), so the followers' setpoints are ready when the NC cycle runs. If it does not run, the pairs fall back to 1:1 gearing.
   - `GVL_XtsTrack` holds the rail line of the reference track (from `XtsTrack3D/track_path.json`). For another track layout it has to be rebuilt from that track's path; switch the cams off with `PRG_XtsDemo.bCurveCams` until then.
7. Set up the HMI:
   - On the IPC, install and license the TF2000 HMI Server.
   - In the HMI server's ADS settings, map `GVL_Xts.stHmi` and `GVL_Xts.stConfig` under PLC1 (local runtime `127.0.0.1.1.1`).
   - Publish, then open `https://<ipc>:2020`. The publish profile in the project points at `127.0.0.1` and holds no password: enter your IPC's address and the server's administrator password in the publish dialog. The project holds no server certificate either; the HMI server creates its own at the first start.

After any PLC data type change, refresh PLC1 in the HMI server mapping, confirm the "Datatype change detected" dialog, then publish again.

The HMI logs in automatically as the administrator (`AUTO_LOGINUSER` in the server settings), which suits a bench or lab demo. For use outside a lab, clear it under TwinCAT HMI Configuration > Server > TcHmiSrv and set user passwords.

## Branding

- **Switch:** Configuration page > **Branding**: *LandonDescamps.com* (blue header) or *Beckhoff* (red header with the Beckhoff logo). The choice is stored in the controller.
- **Colours:** `Beckhoff XTS HMI Demo/Themes/Theme1/XtsStyle.css`.
- **Logo:** replace `Beckhoff XTS HMI Demo/Images/Beckhoff_Logo.svg`. It is shown in white on the header.
- **Header text:** the header container in each `.view` file (brand line and titles).

## Requirements

- TwinCAT 3.1 Build 4026 or later; TF5850 XTS Extension 4.4.x (new XTS Controller, TcIoXts); library Tc3_XTS_Utility.
- TwinCAT HMI 1.14 (TE2000 / TF2000). The version of the `Beckhoff.TwinCAT.HMI.Server.Engineering` package must match the server on the IPC.
- XTS: 6 AT2000-series motor modules in a 1500 mm oval and 4 AT9014 movers, one with the Mover 1 magnet plate; 48 V DC supply for the XTS and 24 V DC control voltage.
- IPC: any TwinCAT 3 IPC with at least four cores, so that the XTS task can have an isolated core of its own (the project's real-time settings use cores 2 and 3 of four; adjust them to your IPC).
- TwinCAT licences on the IPC for PLC, NC PTP, TF5850 and TF2000 (7-day trial licences work for a test). The project names no licence device (dongle): if your licences are on one, select it under SYSTEM > License.

## Credits

Demo, PLC code, HMI, 3D view and tutorial created by **Landon Descamps**, [LandonDescamps.com](https://landondescamps.com).
Built with Beckhoff TwinCAT 3, XTS and TwinCAT HMI. The 3D view uses [three.js](https://threejs.org) (MIT licence).

## Licence

MIT, see [LICENSE](LICENSE). three.js is MIT licensed (`Beckhoff XTS HMI Demo/XtsTrack3D/lib/three-LICENSE.txt`). Beckhoff, TwinCAT and XTS are trademarks of Beckhoff Automation GmbH.
