package com.tokobuoki.okipos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class BluetoothSppBridge {
    private static final UUID SPP_UUID =
            UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    public static final int REQ_BT_PERMISSIONS = 9021;

    private final Activity activity;
    private final WebView webView;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

    private BluetoothSocket socket;
    private OutputStream outputStream;
    private InputStream inputStream;
    private Thread rxThread;
    private volatile boolean rxRunning = false;
    private volatile String connectedName = "";
    private volatile String connectedAddress = "";

    public BluetoothSppBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    private BluetoothAdapter getAdapter() {
        BluetoothManager mgr =
                (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        return mgr != null ? mgr.getAdapter() : BluetoothAdapter.getDefaultAdapter();
    }

    public boolean checkBtPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(
                    activity, Manifest.permission.BLUETOOTH_CONNECT
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    public void requestBtPermissionsInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ActivityCompat.requestPermissions(
                    activity,
                    new String[]{
                            Manifest.permission.BLUETOOTH_CONNECT,
                            Manifest.permission.BLUETOOTH_SCAN
                    },
                    REQ_BT_PERMISSIONS
            );
        }
    }

    public void notifyPermissionResult(boolean granted) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "permission");
            obj.put("granted", granted);
            emitEvent(obj);
        } catch (Exception ignored) {
        }
    }

    private void emitEvent(JSONObject payload) {
        final String js = "window.__onAndroidSppEvent && window.__onAndroidSppEvent(" +
                payload.toString() + ");";
        activity.runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return true;
    }

    @JavascriptInterface
    public boolean hasPermission() {
        return checkBtPermission();
    }

    @JavascriptInterface
    public void requestPermission() {
        activity.runOnUiThread(this::requestBtPermissionsInternal);
    }

    @JavascriptInterface
    public String getStatus() {
        try {
            JSONObject obj = new JSONObject();
            boolean isConn = socket != null && socket.isConnected();
            obj.put("connected", isConn);
            obj.put("name", isConn ? connectedName : "");
            obj.put("address", isConn ? connectedAddress : "");
            obj.put("hasPermission", checkBtPermission());
            obj.put("sdkInt", Build.VERSION.SDK_INT);
            return obj.toString();
        } catch (Exception e) {
            return "{\"connected\":false}";
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String listPairedDevices() {
        JSONArray arr = new JSONArray();
        try {
            if (!checkBtPermission()) {
                return arr.toString();
            }
            BluetoothAdapter adapter = getAdapter();
            if (adapter == null || !adapter.isEnabled()) {
                return arr.toString();
            }
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice dev : bonded) {
                    JSONObject item = new JSONObject();
                    item.put("name", dev.getName() != null ? dev.getName() : "Unknown");
                    item.put("address", dev.getAddress());
                    item.put("type", dev.getType());
                    if (dev.getBluetoothClass() != null) {
                        item.put("majorClass", dev.getBluetoothClass().getMajorDeviceClass());
                    }
                    arr.put(item);
                }
            }
        } catch (Exception e) {
            emitError("listPairedDevices", e.getMessage());
        }
        return arr.toString();
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void connect(final String macAddress) {
        ioExecutor.execute(() -> {
            try {
                if (!checkBtPermission()) {
                    emitError("connect", "Izin Bluetooth belum diberikan. Izinkan Nearby Devices / Bluetooth.");
                    requestPermission();
                    return;
                }
                BluetoothAdapter adapter = getAdapter();
                if (adapter == null || !adapter.isEnabled()) {
                    emitError("connect", "Bluetooth tablet sedang mati. Nyalakan Bluetooth dulu.");
                    return;
                }

                closeSocketInternal(false);

                try {
                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }
                } catch (Exception ignored) {
                }

                BluetoothDevice device = adapter.getRemoteDevice(macAddress);
                String devName = device.getName() != null ? device.getName() : macAddress;

                BluetoothSocket sock = null;
                IOException lastEx = null;

                // Attempt 1: Standard Secure RFCOMM SPP
                try {
                    sock = device.createRfcommSocketToServiceRecord(SPP_UUID);
                    sock.connect();
                } catch (IOException ex1) {
                    lastEx = ex1;
                    closeQuietly(sock);
                    sock = null;
                }

                // Attempt 2: Insecure RFCOMM SPP (very common for Rongta / Feasycom printers)
                if (sock == null) {
                    try {
                        sock = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                        sock.connect();
                    } catch (IOException ex2) {
                        lastEx = ex2;
                        closeQuietly(sock);
                        sock = null;
                    }
                }

                // Attempt 3: Reflection fallback channel 1
                if (sock == null) {
                    try {
                        Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                        sock = (BluetoothSocket) m.invoke(device, 1);
                        if (sock != null) {
                            sock.connect();
                        }
                    } catch (Exception ex3) {
                        closeQuietly(sock);
                        sock = null;
                        if (lastEx == null) {
                            lastEx = new IOException(ex3.getMessage(), ex3);
                        }
                    }
                }

                if (sock == null || !sock.isConnected()) {
                    String errMsg = lastEx != null ? lastEx.getMessage() : "Gagal membuka soket SPP RFCOMM";
                    emitError("connect", "Gagal konek SPP ke " + devName + ": " + errMsg);
                    return;
                }

                this.socket = sock;
                this.outputStream = sock.getOutputStream();
                this.inputStream = sock.getInputStream();
                this.connectedName = devName;
                this.connectedAddress = macAddress;

                startRxLoop();

                JSONObject ok = new JSONObject();
                ok.put("type", "connected");
                ok.put("name", devName);
                ok.put("address", macAddress);
                emitEvent(ok);

            } catch (Exception e) {
                emitError("connect", e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void disconnect() {
        ioExecutor.execute(() -> closeSocketInternal(true));
    }

    @JavascriptInterface
    public void writeBase64(final String base64Data, final String jobId) {
        ioExecutor.execute(() -> {
            try {
                if (socket == null || !socket.isConnected() || outputStream == null) {
                    emitWriteErr(jobId, "Printer SPP belum terhubung.");
                    return;
                }
                byte[] data = Base64.decode(base64Data, Base64.DEFAULT);
                int chunkSize = 1024;
                int offset = 0;
                while (offset < data.length) {
                    int len = Math.min(chunkSize, data.length - offset);
                    outputStream.write(data, offset, len);
                    outputStream.flush();
                    offset += len;
                    if (offset < data.length) {
                        try {
                            Thread.sleep(6);
                        } catch (InterruptedException ignored) {
                        }
                    }
                }

                JSONObject ok = new JSONObject();
                ok.put("type", "write_ok");
                ok.put("jobId", jobId);
                ok.put("bytes", data.length);
                emitEvent(ok);
            } catch (Exception e) {
                emitWriteErr(jobId, e.getMessage());
                closeSocketInternal(true);
            }
        });
    }

    private void startRxLoop() {
        rxRunning = true;
        rxThread = new Thread(() -> {
            byte[] buf = new byte[512];
            while (rxRunning && inputStream != null) {
                try {
                    int n = inputStream.read(buf);
                    if (n > 0) {
                        StringBuilder hex = new StringBuilder();
                        StringBuilder ascii = new StringBuilder();
                        JSONArray arr = new JSONArray();
                        for (int i = 0; i < n; i++) {
                            int v = buf[i] & 0xFF;
                            arr.put(v);
                            if (i > 0) hex.append(' ');
                            hex.append(String.format("%02X", v));
                            ascii.append(v >= 32 && v <= 126 ? (char) v : '.');
                        }
                        JSONObject rx = new JSONObject();
                        rx.put("type", "rx");
                        rx.put("hex", hex.toString());
                        rx.put("ascii", ascii.toString());
                        rx.put("bytes", arr);
                        emitEvent(rx);
                    } else if (n < 0) {
                        break;
                    }
                } catch (Exception e) {
                    if (rxRunning) {
                        closeSocketInternal(true);
                    }
                    break;
                }
            }
        }, "OKIPOS-SPP-RX");
        rxThread.setDaemon(true);
        rxThread.start();
    }

    private void closeSocketInternal(boolean notifyJs) {
        rxRunning = false;
        closeQuietly(inputStream);
        closeQuietly(outputStream);
        closeQuietly(socket);
        inputStream = null;
        outputStream = null;
        socket = null;
        connectedName = "";
        connectedAddress = "";
        if (notifyJs) {
            try {
                JSONObject ev = new JSONObject();
                ev.put("type", "disconnected");
                emitEvent(ev);
            } catch (Exception ignored) {
            }
        }
    }

    private void emitWriteErr(String jobId, String message) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("type", "write_err");
            ev.put("jobId", jobId);
            ev.put("error", message != null ? message : "Write failed");
            emitEvent(ev);
        } catch (Exception ignored) {
        }
    }

    private void emitError(String action, String message) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("type", "error");
            ev.put("action", action);
            ev.put("error", message != null ? message : "Unknown Bluetooth error");
            emitEvent(ev);
        } catch (Exception ignored) {
        }
    }

    private static void closeQuietly(java.io.Closeable c) {
        if (c != null) {
            try {
                c.close();
            } catch (Exception ignored) {
            }
        }
    }

    public void destroy() {
        closeSocketInternal(false);
        ioExecutor.shutdownNow();
    }
}
