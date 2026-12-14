# Philharmonie Luxembourg — portage natif C++17 / Raylib 5.5
# Construction :
#   cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
#   cmake --build build --config Release
# Raylib 5.5 est téléchargé automatiquement (FetchContent) si aucune installation n'est trouvée.
# Pour utiliser une copie locale des sources : -DFETCHCONTENT_SOURCE_DIR_RAYLIB=chemin/vers/raylib
cmake_minimum_required(VERSION 3.16)
project(Philharmonie LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()

find_package(raylib 5.5 QUIET)
if(NOT raylib_FOUND)
  include(FetchContent)
  set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
  set(BUILD_GAMES OFF CACHE BOOL "" FORCE)
  FetchContent_Declare(raylib
    URL https://github.com/raysan5/raylib/archive/refs/tags/5.5.tar.gz
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
  FetchContent_MakeAvailable(raylib)
endif()

file(GLOB PHIL_SOURCES CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp)
add_executable(philharmonie ${PHIL_SOURCES})
target_link_libraries(philharmonie PRIVATE raylib)
if(MSVC)
  target_compile_options(philharmonie PRIVATE /W3 /O2)
else()
  target_compile_options(philharmonie PRIVATE -Wall -O2)
endif()
if(WIN32)
  target_link_libraries(philharmonie PRIVATE winmm)
  set_target_properties(philharmonie PROPERTIES WIN32_EXECUTABLE $<CONFIG:Release>)   # pas de console en Release
endif()
if(APPLE)
  target_link_libraries(philharmonie PRIVATE "-framework IOKit" "-framework Cocoa" "-framework OpenGL")
endif()
