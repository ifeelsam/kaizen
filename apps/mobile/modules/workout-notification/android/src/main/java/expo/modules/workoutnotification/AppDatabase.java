package expo.modules.workoutnotification;

import android.content.Context;
import expo.modules.sqlite.NativeDatabaseBinding;
import expo.modules.sqlite.NativeStatementBinding;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The app's own database, opened from native code. It goes through expo-sqlite's SQLite library, never Android's: two different
 * SQLite libraries in one process do not see each other's file locks, and that can corrupt the file. In Java because
 * those bindings are `internal` to expo-sqlite's Kotlin, which Java can call and Kotlin cannot.
 */
final class AppDatabase implements Sql, AutoCloseable {
  private final NativeDatabaseBinding db = new NativeDatabaseBinding();

  static File file(Context context) {
    return new File(context.getFilesDir(), "SQLite/kaizen.db");
  }

  AppDatabase(Context context) {
    if (db.sqlite3_open(file(context).getPath()) != 0) {
      String message = db.convertSqlLiteErrorToString();
      close();
      throw new IllegalStateException(message);
    }
    // Wait for a write from the app to finish instead of failing.
    if (db.sqlite3_exec("PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;") != 0) {
      close();
      throw new IllegalStateException("cannot set up the database connection");
    }
  }

  @Override
  public List<Map<String, Object>> all(String sql, Object... args) {
    NativeStatementBinding statement = new NativeStatementBinding();
    try {
      if (db.sqlite3_prepare_v2(sql, statement) != 0) throw new IllegalStateException(db.convertSqlLiteErrorToString());
      for (int i = 0; i < args.length; i++) {
        if (statement.bindStatementParam(i + 1, args[i]) != 0) throw new IllegalStateException(statement.getLastErrorMessage());
      }
      List<Map<String, Object>> rows = new ArrayList<>();
      int step;
      while ((step = statement.sqlite3_step()) == 100) { // SQLITE_ROW
        List<String> names = statement.getColumnNames();
        List<Object> values = statement.getColumnValues();
        Map<String, Object> row = new HashMap<>();
        for (int i = 0; i < names.size(); i++) row.put(names.get(i), values.get(i));
        rows.add(row);
      }
      if (step != 101) throw new IllegalStateException(statement.getLastErrorMessage()); // SQLITE_DONE
      return rows;
    } finally {
      statement.sqlite3_finalize();
      statement.close();
    }
  }

  @Override
  public void run(String sql, Object... args) {
    all(sql, args);
  }

  @Override
  public void close() {
    db.sqlite3_close();
    db.close();
  }
}
