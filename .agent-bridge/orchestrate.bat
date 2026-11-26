@echo off
setlocal enabledelayedexpansion
set "ROOT=%~dp0.."
set "B=%ROOT%\.agent-bridge"
set "CMD=%~1"
if "%CMD%"=="" set "CMD=status"

if /i "%CMD%"=="status" goto STATUS
if /i "%CMD%"=="tasks"  goto TASKS
if /i "%CMD%"=="plan"   goto PLAN
if /i "%CMD%"=="build"  goto BUILD
if /i "%CMD%"=="switch" goto SWITCH
if /i "%CMD%"=="sync"   goto SYNC
if /i "%CMD%"=="report" goto REPORT
if /i "%CMD%"=="open"   goto OPEN
if /i "%CMD%"=="models" goto MODELS
goto USAGE

:STATUS
echo ------------------------------------------------------------------
echo   COSMICNEX  -  DUAL-AGENT ORCHESTRATION
echo ------------------------------------------------------------------
echo.
echo == ROLES ==
powershell -NoProfile -Command "$d=Get-Content '%B%\roles.json' -Raw | ConvertFrom-Json; '  mode    : '+$d.mode; '  planner : '+$d.planner.agent+' | '+$d.planner.model; '  builder : '+$d.builder.agent+' | '+$d.builder.model; '  handoff : '+$d.handoff.last_plan"
echo.
echo == STATUS ==
powershell -NoProfile -Command "$d=Get-Content '%B%\status.json' -Raw | ConvertFrom-Json; $d.PSObject.Properties | %% { '{0,-16} = {1}' -f $_.Name,($_.Value | Out-String).Trim() }"
echo.
echo == LATEST PLANNER MESSAGE ==
powershell -NoProfile -Command "Get-Content '%B%\messages\from-antigravity.md' -Tail 8"
echo.
echo == LATEST BUILDER MESSAGE ==
powershell -NoProfile -Command "Get-Content '%B%\messages\from-opencode.md' -Tail 8"
echo.
echo  tasks / plan / build / switch / models / sync / report / open
echo ------------------------------------------------------------------
goto END

:TASKS
powershell -NoProfile -Command "$d=Get-Content '%B%\tasks.json' -Raw | ConvertFrom-Json; $d.tasks | %% { '[${_.status}] {0,-6} {1,-9} {2}' -f $_.id,$_.owner,$_.title }"
goto END

:PLAN
type "%B%\messages\from-antigravity.md"
goto END

:BUILD
type "%B%\messages\from-opencode.md"
goto END

:SWITCH
powershell -NoProfile -Command "$p='%B%\roles.json'; $d=Get-Content $p -Raw|ConvertFrom-Json; $t=$d.planner; $d.planner=$d.builder; $d.builder=$t; $d.mode=$d.builder.agent+'-plans-'+$d.planner.agent+'-builds'; $d|ConvertTo-Json -Depth 6|Set-Content $p; '  roles swapped -> '+$d.mode"
goto END

:SYNC
copy /Y "C:\Users\amr22\.gemini\antigravity\brain\bcbdad79-5053-424b-8068-5baa3624470d\ae_timeline_noir_research.md" "%ROOT%\docs\ANTIGRAVITY_AE_TIMELINE_RESEARCH.md" >nul
echo   research synced to docs\
goto END

:REPORT
call "%~f0" status > "%B%\reports\dashboard-%DATE:/=-%-%TIME::=.%.txt"
echo   report saved in .agent-bridge\reports
goto END

:MODELS
echo   NOS Portal models in this session: none exposed (builder stays on default)
goto END

:OPEN
start "" "http://localhost:5173/"
goto END

:USAGE
echo   usage: orchestrate.bat [status^|tasks^|plan^|build^|switch^|models^|sync^|report^|open]

:END
endlocal
