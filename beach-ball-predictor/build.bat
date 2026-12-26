@echo off
setlocal
if exist "gradlew.bat" (
  call gradlew.bat test build
) else (
  where gradle >nul 2>&1
  if errorlevel 1 (
    echo Gradle is not installed. Copy gradlew, gradlew.bat, and gradle\ from your Bazaar Flipper project,
    echo install Gradle 9.5.1+ with JDK 25, or push this folder to GitHub to build via Actions.
    exit /b 1
  )
  call gradle test build
)
if errorlevel 1 exit /b 1
echo.
echo Built JAR is inside build\libs\
dir /b build\libs\*.jar
