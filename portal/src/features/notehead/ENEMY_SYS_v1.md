# Notehead --- Enemy System Overview

## Enemy System Structure

The enemy roster is organized into three broad families:

1.  **Kenite Fauna** --- creatures that function as sentries, patrol
    threats, ambushers, and territorial defenders.
2.  **Rogues** --- intelligent, mobile opponents who use piloted craft,
    traps, and environmental manipulation.
3.  **Void-touched Entities** --- increasingly unusual and dangerous
    entities whose abilities can alter normal gameplay rules.

Bosses form a separate encounter tier and can draw on the behaviors and
mechanics established by these families.

------------------------------------------------------------------------

## 1. Kenite Fauna

Kenite fauna primarily create movement, timing, detection, and
area-denial challenges. Their behaviors should be readable through clear
silhouettes, movement patterns, and visual telegraphs.

### Watchers --- Stationary Sentries

**Role:** Surveillance and area denial.

-   Remain fixed in position, attached to terrain or hovering in place.
-   Rotate their facing direction in discrete increments.
-   Project a visible vision field or detection cone.
-   Detect the player when the player enters the active vision area.
-   Can trigger pursuit, damage, or an alarm when detection occurs.

**Behavior variants:** - **Watcher:** Slowly rotates through a
predictable quarter-circle pattern. - **Overseer:** Scans a half-circle,
potentially with shorter pauses. - **Twin Watcher:** Uses two
overlapping fields of vision. - **Blind Watcher:** Has a limited blind
spot but rotates less predictably.

Rotation can be timed in beats or other discrete intervals, allowing
players to recognize patterns and move through safe windows.

### Wraiths --- Roaming Fauna

**Role:** Mobile pursuit and patrol pressure.

-   Float through the environment rather than following ordinary ground
    movement.
-   Can follow predetermined patrol paths.
-   May detect and pursue the player.
-   Can move toward the player's last known position.
-   Some variants can temporarily disappear and reappear.

**Behavior variants:** - **Drifter:** Follows a slow, predictable patrol
route. - **Stalker:** Actively follows the player after detection. -
**Flicker:** Periodically phases out and reappears nearby. - **Howler:**
Alerts nearby fauna when it detects the player; it does not need to
attack directly.

### Burrowers --- Terrain-Based Ambushers

**Role:** Surprise attacks and passage obstruction.

-   Remain embedded in floors, walls, or ceilings.
-   Detect nearby player movement or proximity.
-   Emerge briefly to attack or obstruct a route.
-   Retreat into the terrain after attacking.

**Behavior variants:** - **Pincer:** Extends limbs across a narrow
passage. - **Spitter:** Fires a projectile toward the player's
position. - **Shardling:** Splits into several smaller creatures when
disturbed.

------------------------------------------------------------------------

## 2. Rogues

Rogues are intelligent opponents. Unlike fauna, they can operate
technology, coordinate with other enemies, and manipulate the level
environment.

### Rogue Pilots

**Role:** Aerial interception and combat.

-   Pilot independent spacecraft.
-   Patrol routes or areas.
-   Attempt to intercept the player.
-   Can fire projectiles or attempt to ram the player's craft.
-   May retreat when their craft is critically damaged.

Their craft should have a distinct visual identity from the player's
ship: aggressive, asymmetrical, and angular.

### Trappers

**Role:** Environmental manipulation and route denial.

-   Deploy obstacles rather than relying exclusively on direct attacks.
-   Can create temporary barriers.
-   Place proximity mines.
-   Activate environmental hazards.
-   Seal passages or alter available routes.
-   May deploy localized artificial gravitational fields as a more
    advanced obstacle.

### Rogue Commanders

**Role:** Coordinated enemy control and encounter escalation.

-   Coordinate nearby fauna.
-   Alter Watcher rotation patterns.
-   Redirect Wraith patrols.
-   Deploy reinforcements.
-   Activate or modify environmental hazards during encounters.

Defeating a Commander can change the behavior of other enemies in the
encounter.

------------------------------------------------------------------------

## 3. Void-Touched Entities

Void-touched entities introduce more unusual behaviors and can alter the
rules or conditions of an encounter. They are intended as later-stage
threats rather than simple stronger versions of existing fauna.

### Hollows

-   Have lost or distorted their original physical form.
-   Move and behave erratically.
-   Can use unstable movement patterns or unusual attack windows.

### Fractures

-   Consist of terrain fragments that have become mobile or hostile.
-   Can move through, detach from, or disrupt surrounding terrain.
-   Turn parts of the environment into active threats.

### Nulls

-   Suppress Tonation in their immediate vicinity.
-   Can temporarily interfere with player abilities or
    Tonation-dependent systems.
-   Create localized zones where the player's normal capabilities are
    reduced.

### Echoes

-   Imitate the player's movements or actions after a delay.
-   Can reproduce movement patterns with a temporal offset.
-   May use musical intervals or rhythmic delays as the basis for their
    imitation behavior.

------------------------------------------------------------------------

## 4. Boss Encounters

Bosses are distinct encounters that combine or extend established enemy
behaviors. They should introduce more complex patterns, multiple stages,
or changes to the surrounding environment.

### The Matriarch

-   A large territorial creature.
-   Commands or coordinates smaller fauna.
-   Controls or modifies the surrounding environment.
-   Can introduce multi-stage encounters built around managing multiple
    threats.

### The Harbinger

-   A Rogue pilot operating a heavily modified craft.
-   Uses traps, projectiles, and environmental manipulation.
-   Combines aerial combat with changes to the encounter space.

### The Hollow King

-   A former Kenite leader whose physical form has been distorted.
-   Can suppress Tonation in localized areas.
-   Creates encounter phases in which the player's available abilities
    or movement options may change.

### The Null Sovereign

-   A major manifestation of the Void's influence.
-   Represents a late-game threat.
-   Can form the basis of an encounter involving the Notehead's
    collected NoteTails and their use against the Void.

------------------------------------------------------------------------

## 5. Visual Design System

The enemy visual language should be consistent across fauna, Rogues,
Void-touched entities, and bosses.

### Core visual characteristics

-   **Angular silhouettes:** Asymmetrical forms, sharp edges, and
    recognizable profiles.
-   **Restrained colors:** Dark foundations with selective luminous
    accents.
-   **Vector-friendly construction:** Shapes and layered components that
    can be built or animated procedurally.
-   **Expressive movement:** Rotation, distortion, scaling, blinking,
    phasing, and other readable animation cues.

### Implementation-friendly visual construction

  -----------------------------------------------------------------------
  Enemy or component                  Possible procedural construction
  ----------------------------------- -----------------------------------
  Watcher                             Polygon body, rotating vision cone,
                                      animated eye

  Wraith                              Layered polygons, alpha
                                      oscillation, path-based movement

  Burrower                            Terrain integration, animated
                                      polygon limbs

  Rogue craft                         Asymmetrical hull, engine trails,
                                      projectiles

  Void-touched entity                 Distorted geometry, particle
                                      systems, shader effects
  -----------------------------------------------------------------------

These are implementation directions, not mandatory rendering techniques.
Enemy behavior and visual presentation should remain separable so that
variants can reuse common components.
