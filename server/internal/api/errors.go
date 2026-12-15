package api

import (
	"encoding/json"
	"log"
	"net/http"
)

// apiError is returned from handlers and written as the contract's Error body.
type apiError struct {
	Status  int
	Code    string
	Message string
}

func (e *apiError) Error() string { return e.Code + ": " + e.Message }

func errf(status int, code, message string) *apiError {
	return &apiError{Status: status, Code: code, Message: message}
}

func writeError(w http.ResponseWriter, e *apiError) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(e.Status)
	json.NewEncoder(w).Encode(Error{Error: e.Code, Message: e.Message})
}

func responseErrorHandler(w http.ResponseWriter, r *http.Request, err error) {
	if e, ok := err.(*apiError); ok {
		writeError(w, e)
		return
	}
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	writeError(w, errf(http.StatusInternalServerError, "internal", "Something went wrong on the server."))
}

func requestErrorHandler(w http.ResponseWriter, r *http.Request, err error) {
	writeError(w, errf(http.StatusBadRequest, "bad_request", err.Error()))
}
