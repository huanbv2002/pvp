"""Own one suspended Edge process and all its descendants until Node closes stdin."""
import ctypes as ct
from ctypes import wintypes as w
import subprocess
import sys
import _winapi

kernel = ct.WinDLL("kernel32", use_last_error=True)


def api(name, result, *args):
    fn = getattr(kernel, name)
    fn.argtypes, fn.restype = args, result
    return fn


class Limits(ct.Structure):
    _fields_ = [
        ("per_process", ct.c_int64), ("per_job", ct.c_int64), ("flags", w.DWORD),
        ("min_ws", ct.c_size_t), ("max_ws", ct.c_size_t), ("active", w.DWORD),
        ("affinity", ct.c_size_t), ("priority", w.DWORD), ("scheduling", w.DWORD),
        ("io_counters", ct.c_uint64 * 6), ("memory", ct.c_size_t * 4),
    ]


create_job = api("CreateJobObjectW", w.HANDLE, w.LPVOID, w.LPCWSTR)
configure = api("SetInformationJobObject", w.BOOL, w.HANDLE, w.INT, w.LPVOID, w.DWORD)
assign = api("AssignProcessToJobObject", w.BOOL, w.HANDLE, w.HANDLE)
resume = api("ResumeThread", w.DWORD, w.HANDLE)
terminate = api("TerminateJobObject", w.BOOL, w.HANDLE, w.UINT)


def check(value):
    if not value:
        raise ct.WinError(ct.get_last_error())


def main():
    job = create_job(None, None)
    check(job)
    try:
        # JobObjectExtendedLimitInformation, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE.
        limits = Limits(flags=0x2000)
        check(configure(job, 9, ct.byref(limits), ct.sizeof(limits)))
        # No inherited pipe or job handle. Edge cannot spawn children before assignment.
        proc, thread, _, _ = _winapi.CreateProcess(
            sys.argv[1], subprocess.list2cmdline(sys.argv[1:]), None, None, False,
            0x4 | subprocess.CREATE_NO_WINDOW, None, None, subprocess.STARTUPINFO())
        try:
            try:
                check(assign(job, proc))
            except BaseException:
                _winapi.TerminateProcess(proc, 1)
                raise
            check(resume(thread) != 0xffffffff)
            sys.stdin.buffer.read(1)  # EOF also arrives if the Node process crashes.
            check(terminate(job, 0))
            _winapi.WaitForSingleObject(proc, 5000)
        finally:
            _winapi.CloseHandle(thread)
            _winapi.CloseHandle(proc)
    finally:
        _winapi.CloseHandle(job)


if __name__ == "__main__":
    main()
