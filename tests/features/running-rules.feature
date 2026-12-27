Feature: Rules act on records that are added or changed
  An administrator gives the plugin access to the objects its rules need. A few
  seconds after a change, each rule that fits it runs.

  Background:
    Given today has at least 3 minutes left in UTC
    And I am logged in as the administrator
    And the plugin is turned on

  Scenario: A large gift creates a thank-you task, and a small one doesn't
    Given the plugin may:
      | Read   | Transaction |
      | Read   | Person      |
      | Change | Task        |
    When I write a rule:
      | Rule name           | Thank large donors                                  |
      | A record in         | Transaction                                         |
      | Click               | Add a condition                                     |
      | Condition 1         | Amount                                              |
      | Test 1              | is more than                                        |
      | Value 1             | 500                                                 |
      | Create a record in  | Task                                                |
      | Subject             | Thank {{person.firstName}} for ${{amount}}          |
      | Status              | Open                                                |
      | Set another field   | Due Date                                            |
      | Due Date (a date, "today" or "in 5 days") | in 3 days                     |
      | Set another field   | Person                                              |
      | Person              | The Transaction's Person                            |
    Then the rule "Thank large donors" says "When a Transaction is added and Amount is more than 500, create a Task."
    And the rule "Thank large donors" says "Hasn't run yet"
    When someone adds a person:
      | First Name | Rosa             |
      | Last Name  | Rivera           |
      | Email      | rosa@example.org |
    And someone adds a transaction:
      | Direction | Incoming   |
      | Amount    | 20         |
      | Stage     | Received   |
      | Date      | 1 days ago |
      | Person    | Rosa       |
    And someone adds a transaction:
      | Direction | Incoming   |
      | Amount    | 1200       |
      | Stage     | Received   |
      | Date      | 1 days ago |
      | Person    | Rosa       |
    Then soon there is 1 Task "Thank Rosa for $1,200", due "in 3 days"
    And the Tasks are only:
      | Thank Rosa for $1,200 |
    When I open the plugin's screen "rules"
    Then the rule "Thank large donors" says "created: Task"

  Scenario: A change runs a rule once, when it makes the conditions true
    Given the plugin may:
      | Read   | Transaction |
      | Change | Task        |
    When I write a rule:
      | Rule name          | Deposit checks               |
      | A record in        | Transaction                  |
      | Happens            | is changed                   |
      | Click              | Add a condition              |
      | Condition 1        | Method                       |
      | Value 1            | Check                        |
      | Create a record in | Task                         |
      | Subject            | Deposit check {{reference}}  |
      | Status             | Open                         |
      | Set another field  | Due Date                     |
      | Due Date (a date, "today" or "in 5 days") | {{transactionDate}} |
    Then the rule "Deposit checks" says "Hasn't run yet"
    When someone adds a person:
      | First Name | Rosa             |
      | Last Name  | Rivera           |
      | Email      | rosa@example.org |
    And someone adds a transaction:
      | Direction | Incoming   |
      | Amount    | 50         |
      | Stage     | Pledged    |
      | Date      | in 9 days  |
      | Reference | A1         |
      | Person    | Rosa       |
    And someone changes it:
      | Method | Check |
    Then soon there is 1 Task "Deposit check A1", due "in 9 days"
    # Still a check, so the rule doesn't run again. Then it stops being one,
    # and is one again.
    When someone changes it:
      | Reference | A2 |
    And someone changes it:
      | Method | Cash |
    And someone changes it:
      | Method    | Check |
      | Reference | A3    |
    Then soon there is 1 Task "Deposit check A3", due "in 9 days"
    And the Tasks are only:
      | Deposit check A1 |
      | Deposit check A3 |

  Scenario: An email goes to new people, but not to those marked Do not contact
    Given MissionFlow can send email
    And the plugin may:
      | Read | Person |
    When I write a rule:
      | Rule name   | Welcome                     |
      | A record in | Person                      |
      | Do this     | Send an email               |
      | Send to     | The Person's Email          |
      | Subject     | Welcome, {{firstName}}!     |
      | Message     | Thank you for joining us.   |
    Then the rule "Welcome" says "When a Person is added, send an email."
    When someone adds a person:
      | First Name     | Sam             |
      | Last Name      | Park            |
      | Email          | sam@example.org |
      | Do not contact | Yes             |
    And someone adds a person:
      | First Name | Rosa             |
      | Last Name  | Rivera           |
      | Email      | rosa@example.org |
    Then soon the emails sent are only:
      | rosa@example.org | Welcome, Rosa! |
    And the plugin's log says "no email sent, because the person is marked Do not contact"

  Scenario: A rule can fill in a record of a custom object
    Given there is a custom object "Kayak" with a text field "Condition"
    And the plugin may:
      | Change | Kayak |
    When I write a rule:
      | Rule name         | Check new kayaks     |
      | A record in       | Kayak                |
      | Do this           | Update the record    |
      | Set another field | Condition            |
      | Condition         | {{name}} needs a look |
    Then the rule "Check new kayaks" says "Hasn't run yet"
    When someone adds a kayak:
      | Name | Osprey |
    Then soon the record shows "Osprey needs a look"

  Scenario: A rule that fails says why, and the others still run
    Given the plugin may:
      | Read   | Person |
      | Change | Task   |
    # With no email account, the first of these can't work.
    When I write a rule:
      | Rule name   | A welcome                 |
      | A record in | Person                    |
      | Do this     | Send an email             |
      | Send to     | The Person's Email        |
      | Subject     | Welcome                   |
      | Message     | Thank you for joining us. |
    Then the rule "A welcome" says "Hasn't run yet"
    When I write a rule:
      | Rule name          | Call new people     |
      | A record in        | Person              |
      | Create a record in | Task                |
      | Subject            | Call {{fullName}}   |
      | Status             | Open                |
      | Set another field  | Due Date            |
      | Due Date (a date, "today" or "in 5 days") | in 2 days |
    Then the rule "Call new people" says "Hasn't run yet"
    When someone adds a person:
      | First Name | Rosa             |
      | Last Name  | Rivera           |
      | Email      | rosa@example.org |
    Then soon there is 1 Task "Call Rosa Rivera", due "in 2 days"
    When I open the plugin's screen "rules"
    Then the rule "A welcome" says "no email account is set up to send"
