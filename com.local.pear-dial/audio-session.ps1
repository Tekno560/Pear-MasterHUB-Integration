# Local Windows audio-session worker. No network, no administrator rights.
# Compiled once in memory; every request reads the current session volume.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$src = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

public static class PearAudio {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class DeviceEnumerator { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDeviceEnumerator {
        [PreserveSig] int EnumAudioEndpoints(int flow, uint state, out IDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
    }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDeviceCollection {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int Item(uint index, out IDevice device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDevice {
        [PreserveSig] int Activate(ref Guid iid, uint clsctx, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
        [PreserveSig] int OpenPropertyStore(uint access, out IntPtr store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ISessionManager {
        [PreserveSig] int GetAudioSessionControl(IntPtr guid, uint flags, out IntPtr control);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr guid, uint flags, out IntPtr volume);
        [PreserveSig] int GetSessionEnumerator(out ISessionEnumerator sessions);
    }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ISessionEnumerator {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, out ISessionControl control);
    }
    [ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ISessionControl { }
    // Flatten the inherited IAudioSessionControl slots to preserve COM vtable order.
    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ISessionControl2 {
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName(out IntPtr name);
        [PreserveSig] int SetDisplayName(IntPtr name, IntPtr context);
        [PreserveSig] int GetIconPath(out IntPtr path);
        [PreserveSig] int SetIconPath(IntPtr path, IntPtr context);
        [PreserveSig] int GetGroupingParam(out Guid grouping);
        [PreserveSig] int SetGroupingParam(ref Guid grouping, IntPtr context);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr events);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr events);
        [PreserveSig] int GetSessionIdentifier(out IntPtr id);
        [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
        [PreserveSig] int GetProcessId(out uint pid);
        [PreserveSig] int IsSystemSoundsSession();
    }
    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ISimpleAudioVolume {
        [PreserveSig] int SetMasterVolume(float level, ref Guid context);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    private class Match {
        public ISessionControl Control;
        public ISimpleAudioVolume Volume;
        public float Level;
        public bool Muted;
        public int Rank;
    }
    public class Result {
        public double state {get;set;}
        public bool isMuted {get;set;}
        public int sessions {get;set;}
    }
    private static void Check(int hr) { if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
    private static void Release(object value) { if (value != null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value); }
    private static string Normalize(string name) {
        name=(name??"").Trim();
        if(name.EndsWith(".exe",StringComparison.OrdinalIgnoreCase)) name=name.Substring(0,name.Length-4);
        return name;
    }
    public static Result Execute(string op, double value, string processName) {
        if(op!="get" && op!="adjust" && op!="set" && op!="mute") throw new ArgumentException("Invalid audio command");
        if(Double.IsNaN(value)||Double.IsInfinity(value)) throw new ArgumentException("Invalid volume");
        // Only exact executable names. Never target arbitrary browser sessions.
        var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if(String.IsNullOrWhiteSpace(processName)) {
            names.Add("YouTube Music"); names.Add("youtube-music"); names.Add("Pear Desktop"); names.Add("pear-desktop"); names.Add("Pear");
        } else {
            string name=Normalize(processName);
            if(name.Length==0 || name.IndexOfAny(new char[]{'/', '\\', '*', '?'})>=0) throw new ArgumentException("Use the exact executable name, not a path or wildcard");
            names.Add(name);
        }
        var pids=new HashSet<uint>();
        foreach(Process p in Process.GetProcesses()) {
            try { if(names.Contains(p.ProcessName)) pids.Add((uint)p.Id); } catch {} finally { p.Dispose(); }
        }
        if(pids.Count==0) throw new InvalidOperationException("Pear process not found");
        IDeviceEnumerator enumerator=null; IDeviceCollection devices=null; IDevice defaultDevice=null;
        var matches=new List<Match>(); string defaultId="";
        try {
            enumerator=(IDeviceEnumerator)new DeviceEnumerator();
            if(enumerator.GetDefaultAudioEndpoint(0,1,out defaultDevice)>=0 && defaultDevice!=null) defaultDevice.GetId(out defaultId);
            Check(enumerator.EnumAudioEndpoints(0,1,out devices)); // eRender, DEVICE_STATE_ACTIVE
            uint count; Check(devices.GetCount(out count));
            for(uint i=0;i<count;i++) {
                IDevice device=null; object managerObj=null; ISessionEnumerator sessions=null;
                try {
                    Check(devices.Item(i,out device)); string deviceId; Check(device.GetId(out deviceId));
                    Guid iid=typeof(ISessionManager).GUID; Check(device.Activate(ref iid,23,IntPtr.Zero,out managerObj));
                    var manager=(ISessionManager)managerObj;
                    Check(manager.GetSessionEnumerator(out sessions)); int total; Check(sessions.GetCount(out total));
                    for(int j=0;j<total;j++) {
                        ISessionControl control=null;
                        try {
                            Check(sessions.GetSession(j,out control)); var ctl=(ISessionControl2)control;
                            uint pid; int sessionState;
                            if(ctl.GetProcessId(out pid)<0 || !pids.Contains(pid) || ctl.GetState(out sessionState)<0 || sessionState==2 || ctl.IsSystemSoundsSession()==0) continue;
                            var volume=(ISimpleAudioVolume)control; float level; bool muted;
                            Check(volume.GetMasterVolume(out level)); Check(volume.GetMute(out muted));
                            matches.Add(new Match {Control=control,Volume=volume,Level=level,Muted=muted,Rank=(sessionState==1?2:0)+(deviceId==defaultId?1:0)});
                            control=null; // retained until the complete operation has finished
                        } catch(COMException) {} catch(InvalidCastException) {} finally { Release(control); }
                    }
                } catch(COMException) {} finally { Release(sessions); Release(managerObj); Release(device); }
            }
            if(matches.Count==0) throw new InvalidOperationException("No Pear audio session; play a song first");
            Match primary=matches[0]; foreach(Match m in matches) if(m.Rank>primary.Rank) primary=m;
            double target=primary.Level*100.0; bool mute=primary.Muted;
            if(op=="adjust") target=Math.Max(0,Math.Min(100,Math.Round(target,1)+value));
            if(op=="set") target=Math.Max(0,Math.Min(100,value));
            if(op=="mute") mute=!mute;
            Guid context=Guid.Empty; int success=0;
            if(op!="get") {
                foreach(Match m in matches) {
                    int hr=op=="mute"?m.Volume.SetMute(mute,ref context):m.Volume.SetMasterVolume((float)(target/100.0),ref context);
                    if(hr>=0) success++;
                }
                if(success==0) throw new InvalidOperationException("Windows rejected the Pear audio adjustment");
            }
            return new Result {state=Math.Round(target,2),isMuted=mute,sessions=matches.Count};
        } finally {
            foreach(Match m in matches) Release(m.Control);
            Release(devices); Release(defaultDevice); Release(enumerator);
        }
    }
}
'@
try {
    Add-Type -TypeDefinition $src -Language CSharp
    [Console]::WriteLine('{"ready":true}')
} catch {
    [Console]::WriteLine((@{ready=$false;error=$_.Exception.Message} | ConvertTo-Json -Compress))
    exit 1
}
while ($null -ne ($line = [Console]::ReadLine())) {
    $req = $null
    try {
        $req = ConvertFrom-Json -InputObject $line
        $result = [PearAudio]::Execute([string]$req.op,[double]$req.value,[string]$req.processName)
        [Console]::WriteLine((@{id=$req.id;result=$result} | ConvertTo-Json -Compress))
    } catch {
        [Console]::WriteLine((@{id=$req.id;error=$_.Exception.GetBaseException().Message} | ConvertTo-Json -Compress))
    }
}
