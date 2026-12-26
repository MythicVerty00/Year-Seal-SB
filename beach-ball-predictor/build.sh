#!/usr/bin/env bash
set -euo pipefail

if [ -x "./gradlew" ]; then
  ./gradlew test build
elif command -v gradle >/dev/null 2>&1; then
  gradle test build
else
  echo "Gradle is not installed. Copy gradlew, gradlew.bat, and gradle/ from your Bazaar Flipper project,"
  echo "install Gradle 9.5.1+ with JDK 25, or push this folder to GitHub to build via Actions."
  exit 1
fi

echo ""
echo "Built JAR location:"
ls -lh build/libs/*.jar
