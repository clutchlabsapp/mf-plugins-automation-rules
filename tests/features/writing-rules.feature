Feature: Administrators write rules on the "Automation rules" screen
  The form offers only what the plugin may use, and a rule that couldn't work
  can't be turned on.

  Background:
    Given I am logged in as the administrator
    And the plugin is turned on

  Scenario: With no access to any object, the screen says what to do
    When I open the plugin's screen "rules"
    Then I see "This plugin can't use any objects yet."

  Scenario: An unfinished rule is refused, unless it is off
    Given the plugin may:
      | Read   | Person |
      | Change | Task   |
    When I write a rule:
      | Rule name          | Call new people     |
      | A record in        | Person              |
      | Click              | Add a condition     |
      | Condition 1        | First Name          |
      | Create a record in | Task                |
      | Subject            | Call {{nickname}}   |
    Then I see "Enter what to compare First Name with"
    And I see "Person has no field for {{nickname}}"
    And I see "Choose a value for Status"
    And the box "Subject" has "Call {{nickname}}"
    When I untick "Turn this rule on"
    And I click "Save rule"
    Then the rule "Call new people" says "Off."
    When I click "Turn on" on the rule "Call new people"
    Then I see "Call new people wasn't turned on."

  Scenario: A rule can be changed, turned off and on, and removed
    Given the plugin may:
      | Change | Person |
    When I write a rule:
      | Rule name         | Tag new people    |
      | A record in       | Person            |
      | Do this           | Update the record |
      | Set another field | Notes             |
      | Notes             | New this year     |
    Then the rule "Tag new people" says "When a Person is added, update the Person."
    When I click "Edit" on the rule "Tag new people"
    Then the box "Notes" has "New this year"
    When I choose "is added or changed" from "Happens"
    And I click "Save rule"
    Then the rule "Tag new people" says "When a Person is added or changed, update the Person."
    When I click "Turn off" on the rule "Tag new people"
    Then the rule "Tag new people" says "Off."
    When I click "Turn on" on the rule "Tag new people"
    Then the rule "Tag new people" says "On."
    When I click "Remove" on the rule "Tag new people"
    And I click "Keep it"
    Then the rule "Tag new people" says "On."
    When I click "Remove" on the rule "Tag new people"
    And I click "Yes, remove it"
    Then there is no rule "Tag new people"
